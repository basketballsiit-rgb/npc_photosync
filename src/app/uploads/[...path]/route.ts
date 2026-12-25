import { NextRequest, NextResponse } from "next/server";
import path from "path";
import fs from "fs/promises";
import { existsSync } from "fs";
import { GET as imageProxyGet } from "@/app/api/v1/image-proxy/[mediaId]/route";

export const dynamic = "force-dynamic";

const MIME_TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
};

export async function GET(
  req: NextRequest,
  { params }: { params: { path: string[] } }
) {
  try {
    const subPath = params.path.join("/");
    // Prevent directory traversal attacks
    if (subPath.includes("..")) {
      return new NextResponse("Forbidden", { status: 403 });
    }

    const baseUploadPath =
      process.env.LOCAL_MEDIA_STORAGE_PATH || "./public/uploads";
    const filePath = path.resolve(baseUploadPath, subPath);

    if (!existsSync(filePath)) {
      // Dynamic Google Drive fallback for report/, original/, or missing thumbs/
      const folderType = params.path[0];
      const fileName = params.path[params.path.length - 1] || "";
      if (["report", "original", "thumbs"].includes(folderType) && fileName) {
        const mediaId = fileName.replace(/\.[^/.]+$/, "");
        const proxyType = folderType === "thumbs" ? "thumb" : folderType === "original" ? "original" : "report";
        const proxyUrl = new URL(req.url);
        proxyUrl.searchParams.set("type", proxyType);
        const proxyReq = new NextRequest(proxyUrl, { headers: req.headers });
        return imageProxyGet(proxyReq, { params: { mediaId } });
      }
      return new NextResponse("File Not Found", { status: 404 });
    }

    const fileBuffer = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=604800, immutable",
      },
    });
  } catch (error: any) {
    console.error("Error serving upload file:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
