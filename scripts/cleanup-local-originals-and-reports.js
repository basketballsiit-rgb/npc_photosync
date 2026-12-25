/**
 * Safe cleanup script to reclaim server disk space by removing local `original/` and `report/`
 * files ONLY for media items that are verified to have a real Google Drive file ID.
 * Local `thumbs/` WebP files (~35 KB each) are ALWAYS preserved for fast gallery loading.
 *
 * Usage:
 *   node scripts/cleanup-local-originals-and-reports.js            # Dry-run (default, no deletion)
 *   node scripts/cleanup-local-originals-and-reports.js --execute  # Actually delete verified files
 */

const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");

const prisma = new PrismaClient();

function isRealDriveId(driveFileId) {
  if (!driveFileId || typeof driveFileId !== "string") return false;
  if (
    driveFileId.startsWith("mock_") ||
    driveFileId.startsWith("err_") ||
    driveFileId.startsWith("drive_") ||
    driveFileId.startsWith("pending_")
  ) {
    return false;
  }
  return driveFileId.length >= 10;
}

async function main() {
  const execute = process.argv.includes("--execute");
  const baseUploadPath = process.env.LOCAL_MEDIA_STORAGE_PATH || "./public/uploads";

  console.log("=== NPC_PhotoSync Disk Cleanup (Keep Thumbs Only) ===");
  console.log(`Mode: ${execute ? "EXECUTE (deleting verified files)" : "DRY-RUN (simulation only)"}`);
  console.log(`Storage root: ${path.resolve(baseUploadPath)}`);

  const mediaList = await prisma.mediaFile.findMany({
    include: {
      album: { select: { albumCode: true } },
    },
  });

  let verifiedCount = 0;
  let skippedNoDrive = 0;
  let deletedFiles = 0;
  let reclaimedBytes = 0;

  for (const media of mediaList) {
    if (!isRealDriveId(media.driveFileId)) {
      skippedNoDrive++;
      continue;
    }
    verifiedCount++;
    const albumCode = media.album?.albumCode;
    if (!albumCode) continue;

    // 1. Check report/<albumCode>/<id>.jpg
    const reportPath = path.resolve(baseUploadPath, "report", albumCode, `${media.id}.jpg`);
    if (fs.existsSync(reportPath)) {
      const size = fs.statSync(reportPath).size;
      reclaimedBytes += size;
      deletedFiles++;
      if (execute) {
        fs.unlinkSync(reportPath);
      }
    }

    // 2. Check original/<albumCode>/<id>.*
    const originalDir = path.resolve(baseUploadPath, "original", albumCode);
    const fileExt = path.extname(media.fileName || "");
    const possibleExts = Array.from(new Set([fileExt, ".jpg", ".jpeg", ".png", ".webp", ".heic"].filter(Boolean)));
    for (const ext of possibleExts) {
      const origPath = path.join(originalDir, `${media.id}${ext.startsWith(".") ? ext : "." + ext}`);
      if (fs.existsSync(origPath)) {
        const size = fs.statSync(origPath).size;
        reclaimedBytes += size;
        deletedFiles++;
        if (execute) {
          fs.unlinkSync(origPath);
        }
      }
    }
  }

  console.log("----------------------------------------------------");
  console.log(`Total Media in DB      : ${mediaList.length}`);
  console.log(`Verified on GoogleDrive: ${verifiedCount}`);
  console.log(`Skipped (no Drive ID)  : ${skippedNoDrive}`);
  console.log(`Files to remove        : ${deletedFiles}`);
  console.log(`Space to reclaim       : ${(reclaimedBytes / (1024 * 1024)).toFixed(2)} MB`);
  if (!execute && deletedFiles > 0) {
    console.log("\nRun with --execute to actually delete these files.");
  }
}

main()
  .catch((err) => {
    console.error("Cleanup error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
