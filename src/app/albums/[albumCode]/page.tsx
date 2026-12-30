"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { LinkProjectModal } from "@/components/gallery/LinkProjectModal";
import {
  ArrowLeft,
  Calendar,
  Building,
  Image as ImageIcon,
  HardDrive,
  Download,
  CheckSquare,
  Square,
  Sparkles,
  QrCode,
  ExternalLink,
  Bot,
  Camera,
  CheckCircle2,
  Share2,
  FileText,
  Printer,
  Copy,
  X,
  Loader2,
  Link as LinkIcon,
  Plus,
  Upload,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  Newspaper,
  FolderInput,
  Tag,
} from "lucide-react";
import { AlbumType } from "@prisma/client";
import { showAlert, npcSwal } from "@/lib/sweetalert";
import LineShareModal from "@/components/gallery/LineShareModal";
import { MovePhotoModal } from "@/components/admin/MovePhotoModal";
import { parseNewsDescription, formatSocialShareText } from "@/lib/news-utils";
import { getValidDriveFolderUrl } from "@/lib/drive-utils";
import { normalizeBuddhistEraDate, normalizeBuddhistEraYear } from "@/lib/date-utils";

interface MediaItem {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  width?: number | null;
  height?: number | null;
  thumbnailWebpUrl: string;
  reportReadyJpgUrl: string;
  capturedAt?: string | null;
  createdAt?: string | null;
  cameraModel?: string | null;
  aiCaption?: string | null;
  aiTagsJson?: string | null;
  isFeatured: boolean;
}

interface AlbumDetail {
  id: string;
  albumCode: string;
  title: string;
  description?: string | null;
  eventDate: string;
  academicYear: number;
  semester: number;
  albumType: AlbumType;
  projectId?: string | null;
  divisionName: string;
  departmentName?: string | null;
  driveFolderUrl?: string | null;
  drivePathDisplay?: string | null;
  photoCount: number;
  totalSizeBytes: number;
  tags?: { tagName: string }[];
  project?: {
    projectCode: string;
    projectName: string;
    ownerTeacherName?: string;
  } | null;
  mediaFiles: MediaItem[];
}

export default function AlbumDetailPage() {
  const params = useParams();
  const router = useRouter();
  const albumCode = params.albumCode as string;

  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [activeLightboxMedia, setActiveLightboxMedia] = useState<MediaItem | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isLineModalOpen, setIsLineModalOpen] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [driveCopySuccess, setDriveCopySuccess] = useState(false);
  const [isAddPhotosModalOpen, setIsAddPhotosModalOpen] = useState(false);
  const [addPhotosFiles, setAddPhotosFiles] = useState<File[]>([]);
  const [addPhotosPreviewUrls, setAddPhotosPreviewUrls] = useState<string[]>([]);
  const [isUploadingMore, setIsUploadingMore] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState("");
  const [uploadProgressPercent, setUploadProgressPercent] = useState<number>(0);
  const [lineSharedSuccess, setLineSharedSuccess] = useState(false);
  const [downloadingMediaId, setDownloadingMediaId] = useState<string | null>(null);
  const [isLineBrowser, setIsLineBrowser] = useState(false);

  // Move photo modal states
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [photosToMove, setPhotosToMove] = useState<
    Array<{
      id: string;
      fileName: string;
      thumbnailUrl: string;
      caption?: string | null;
    }>
  >([]);

  const openMoveModalForSingle = (media: MediaItem) => {
    setPhotosToMove([
      {
        id: media.id,
        fileName: media.fileName,
        thumbnailUrl: formatMediaUrl(media.thumbnailWebpUrl, media.id, "thumb"),
        caption: media.aiCaption,
      },
    ]);
    setIsMoveModalOpen(true);
  };

  const openMoveModalForSelected = () => {
    if (selectedMediaIds.length === 0 || !album) return;
    const selectedItems = album.mediaFiles.filter((m) =>
      selectedMediaIds.includes(m.id)
    );
    setPhotosToMove(
      selectedItems.map((m) => ({
        id: m.id,
        fileName: m.fileName,
        thumbnailUrl: formatMediaUrl(m.thumbnailWebpUrl, m.id, "thumb"),
        caption: m.aiCaption,
      }))
    );
    setIsMoveModalOpen(true);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const isLine = /Line\//i.test(navigator.userAgent);
      setIsLineBrowser(isLine);
      // If user opened inside LINE in-app browser without openExternalBrowser=1,
      // redirect with parameter to trigger external browser opening on Android
      if (isLine && !window.location.search.includes("openExternalBrowser=1")) {
        const url = new URL(window.location.href);
        url.searchParams.set("openExternalBrowser", "1");
        window.location.replace(url.toString());
      }
    }
  }, []);

  useEffect(() => {
    if (albumCode) {
      loadAlbum();
    }
  }, [albumCode]);

  const getClientBasePath = () => {
    if (typeof window !== "undefined") {
      return window.location.pathname.startsWith("/npc_photosync") ? "/npc_photosync" : "";
    }
    return "";
  };

  const formatMediaUrl = (
    url?: string | null,
    fallbackMediaId?: string,
    fallbackType: "thumb" | "report" = "thumb"
  ) => {
    const base = getClientBasePath();
    if (!url) {
      return fallbackMediaId
        ? `${base}/api/v1/image-proxy/${fallbackMediaId}?type=${fallbackType}`
        : "";
    }
    if (url.startsWith("http://") || url.startsWith("https://")) {
      return url;
    }
    if (url.startsWith("/npc_photosync/")) {
      return url;
    }
    const cleanUrl = url.startsWith("/") ? url : `/${url}`;
    return `${base}${cleanUrl}`;
  };

  const loadAlbum = async () => {
    setIsLoading(true);
    try {
      const base = getClientBasePath();
      // 1. Try direct fetch by albumCode / albumId
      const directRes = await fetch(`${base}/api/albums/${encodeURIComponent(albumCode)}`);
      if (directRes.ok) {
        const directData = await directRes.json();
        if (directData.success && directData.album) {
          setAlbum(directData.album);
          setIsLoading(false);
          return;
        }
      }

      // 2. Fallback to list query
      const res = await fetch(`${base}/api/albums?q=${encodeURIComponent(albumCode)}`);
      const data = await res.json();
      if (data.success && data.data && data.data.length > 0) {
        const found = data.data.find(
          (a: any) => a.albumCode === albumCode || a.id === albumCode
        );

        if (found) {
          setAlbum({
            ...found,
            mediaFiles: found.mediaFiles || [],
          });
        }
      }
    } catch (err) {
      console.error("Failed to load album details:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Date Filter & Grouping State
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>("ALL");
  const [isGroupedByDate, setIsGroupedByDate] = useState<boolean>(true);

  // Helper to extract YYYY-MM-DD in Asia/Bangkok timezone
  const getMediaDateKey = (media?: MediaItem | null): string => {
    if (!media) return "no-date";
    const dateStr = media.capturedAt || media.createdAt;
    if (!dateStr) return "no-date";
    try {
      const rawDate = new Date(dateStr);
      if (isNaN(rawDate.getTime())) return "no-date";
      const d = normalizeBuddhistEraDate(rawDate);
      const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      return formatter.format(d);
    } catch {
      return "no-date";
    }
  };

  const formatThaiDateHeading = (dateKey: string): string => {
    if (!dateKey || dateKey === "no-date") return "ภาพไม่ระบุวันที่";
    try {
      const [rawYear, month, day] = dateKey.split("-").map(Number);
      const year = normalizeBuddhistEraYear(rawYear);
      const date = new Date(year, month - 1, day);
      const dayNames = [
        "วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ",
        "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์",
      ];
      const monthNames = [
        "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
        "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
      ];
      const thaiDayName = dayNames[date.getDay()];
      const thaiMonth = monthNames[month - 1];
      const thaiYear = year + 543;
      return `${thaiDayName}ที่ ${day} ${thaiMonth} ${thaiYear}`;
    } catch {
      return dateKey;
    }
  };

  const formatThaiDateShort = (dateKey: string): string => {
    if (!dateKey || dateKey === "no-date") return "ไม่ระบุวันที่";
    try {
      const [rawYear, month, day] = dateKey.split("-").map(Number);
      const year = normalizeBuddhistEraYear(rawYear);
      const monthShort = [
        "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
        "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
      ];
      return `${day} ${monthShort[month - 1]} ${year + 543}`;
    } catch {
      return dateKey;
    }
  };

  // Group media by date
  interface DateGroup {
    dateKey: string;
    thaiHeading: string;
    thaiShort: string;
    items: MediaItem[];
  }

  const dateGroups: DateGroup[] = React.useMemo(() => {
    if (!album?.mediaFiles || album.mediaFiles.length === 0) return [];

    const map = new Map<string, MediaItem[]>();
    for (const media of album.mediaFiles) {
      const key = getMediaDateKey(media);
      const list = map.get(key) || [];
      list.push(media);
      map.set(key, list);
    }

    // Sort descending: newest date first
    const sortedKeys = Array.from(map.keys()).sort((a, b) => {
      if (a === "no-date") return 1;
      if (b === "no-date") return -1;
      return b.localeCompare(a);
    });

    return sortedKeys.map((dateKey) => ({
      dateKey,
      thaiHeading: formatThaiDateHeading(dateKey),
      thaiShort: formatThaiDateShort(dateKey),
      items: map.get(dateKey) || [],
    }));
  }, [album?.mediaFiles]);

  // Active media list respecting date filter (used for Lightbox and count calculations)
  const activeMediaList = React.useMemo(() => {
    if (!album?.mediaFiles) return [];
    if (selectedDateFilter === "ALL") {
      // Flatten groups in date order (newest dates first)
      return dateGroups.length > 0 ? dateGroups.flatMap((g) => g.items) : album.mediaFiles;
    }
    const currentGroup = dateGroups.find((g) => g.dateKey === selectedDateFilter);
    return currentGroup ? currentGroup.items : album.mediaFiles;
  }, [album?.mediaFiles, selectedDateFilter, dateGroups]);

  // Touch swipe state for Lightbox navigation
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const [touchEndY, setTouchEndY] = useState<number | null>(null);
  const [isFullOriginalView, setIsFullOriginalView] = useState(false);

  useEffect(() => {
    setIsFullOriginalView(false);
  }, [activeLightboxMedia?.id]);

  const getAspectRatioLabel = (w?: number | null, h?: number | null) => {
    if (!w || !h) return "";
    const ratio = w / h;
    if (Math.abs(ratio - 16 / 9) < 0.05) return "16:9";
    if (Math.abs(ratio - 4 / 3) < 0.05) return "4:3";
    if (Math.abs(ratio - 3 / 2) < 0.05) return "3:2";
    if (Math.abs(ratio - 1) < 0.05) return "1:1";
    if (Math.abs(ratio - 9 / 16) < 0.05) return "9:16";
    if (Math.abs(ratio - 3 / 4) < 0.05) return "3:4";
    if (Math.abs(ratio - 2 / 3) < 0.05) return "2:3";
    return `${w}:${h}`;
  };

  const currentMediaIndex =
    activeMediaList.findIndex((m) => m.id === activeLightboxMedia?.id) ?? -1;
  const totalMediaCount = activeMediaList.length;

  const handleNextPhoto = () => {
    if (activeMediaList.length <= 1) return;
    const currentIdx = activeMediaList.findIndex((m) => m.id === activeLightboxMedia?.id);
    const nextIdx = (currentIdx + 1) % activeMediaList.length;
    setActiveLightboxMedia(activeMediaList[nextIdx]);
  };

  const handlePrevPhoto = () => {
    if (activeMediaList.length <= 1) return;
    const currentIdx = activeMediaList.findIndex((m) => m.id === activeLightboxMedia?.id);
    const prevIdx =
      (currentIdx - 1 + activeMediaList.length) % activeMediaList.length;
    setActiveLightboxMedia(activeMediaList[prevIdx]);
  };

  // Keyboard navigation for Lightbox (Arrow Left / Right, Escape)
  useEffect(() => {
    if (!activeLightboxMedia) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        handleNextPhoto();
      } else if (e.key === "ArrowLeft") {
        handlePrevPhoto();
      } else if (e.key === "Escape") {
        setActiveLightboxMedia(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeLightboxMedia, album]);

  // Touch Swipe Handlers for mobile (Enhanced with X/Y tracking & friendly thumb threshold)
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEndX(null);
    setTouchEndY(null);
    if (e.touches[0]) {
      setTouchStartX(e.touches[0].clientX);
      setTouchStartY(e.touches[0].clientY);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches[0]) {
      setTouchEndX(e.touches[0].clientX);
      setTouchEndY(e.touches[0].clientY);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const finalX = touchEndX ?? (e.changedTouches[0] ? e.changedTouches[0].clientX : null);
    const finalY = touchEndY ?? (e.changedTouches[0] ? e.changedTouches[0].clientY : null);

    if (touchStartX !== null && finalX !== null && touchStartY !== null && finalY !== null) {
      const diffX = touchStartX - finalX;
      const diffY = touchStartY - finalY;
      const minSwipeDistance = 35; // friendly threshold for mobile thumbs

      // Only trigger if horizontal swipe is greater than vertical drag
      if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > minSwipeDistance) {
        if (diffX > 0) {
          // Swiped Left -> Next Photo
          handleNextPhoto();
        } else {
          // Swiped Right -> Previous Photo
          handlePrevPhoto();
        }
      }
    }

    setTouchStartX(null);
    setTouchStartY(null);
    setTouchEndX(null);
    setTouchEndY(null);
  };

  // Toggle selection
  const toggleSelectMedia = (id: string) => {
    setSelectedMediaIds((prev) =>
      prev.includes(id) ? prev.filter((mId) => mId !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    if (!album) return;
    if (selectedDateFilter === "ALL") {
      setSelectedMediaIds(album.mediaFiles.map((m) => m.id));
    } else {
      const currentGroup = dateGroups.find((g) => g.dateKey === selectedDateFilter);
      if (currentGroup) {
        const groupIds = currentGroup.items.map((m) => m.id);
        setSelectedMediaIds((prev) => Array.from(new Set([...prev, ...groupIds])));
      }
    }
  };

  const clearSelection = () => {
    setSelectedMediaIds([]);
  };

  const selectFeaturedOnly = () => {
    if (!album) return;
    const targetItems = selectedDateFilter === "ALL"
      ? album.mediaFiles
      : (dateGroups.find((g) => g.dateKey === selectedDateFilter)?.items || album.mediaFiles);
    const featured = targetItems
      .filter((m) => m.isFeatured)
      .map((m) => m.id);
    setSelectedMediaIds(
      featured.length > 0 ? featured : targetItems.slice(0, 4).map((m) => m.id)
    );
  };

  // Toggle selection for all photos in a specific date group
  const toggleSelectDateGroup = (dateKey: string) => {
    const group = dateGroups.find((g) => g.dateKey === dateKey);
    if (!group) return;
    const groupIds = group.items.map((m) => m.id);
    const allSelected = groupIds.length > 0 && groupIds.every((id) => selectedMediaIds.includes(id));

    if (allSelected) {
      setSelectedMediaIds((prev) => prev.filter((id) => !groupIds.includes(id)));
    } else {
      setSelectedMediaIds((prev) => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  // Check if running inside LINE in-app browser and guide user to Chrome / Safari
  const checkLineBrowserAndPrompt = () => {
    if (typeof navigator !== "undefined" && /Line\//i.test(navigator.userAgent)) {
      npcSwal.fire({
        icon: "warning",
        title: "แอป LINE บล็อกการดาวน์โหลดไฟล์",
        html: `
          <div style="text-align: left; font-size: 13px; line-height: 1.6; color: #f1f5f9; background: rgba(255,255,255,0.05); padding: 14px; border-radius: 16px; border: 1px solid rgba(245,158,11,0.3); margin-top: 10px;">
            <p style="margin-bottom: 8px;">เบราว์เซอร์ภายในแอป LINE จะบล็อกการบันทึกไฟล์ลงเครื่องโดยตรง</p>
            <p style="margin-bottom: 8px;"><strong style="color: #38bdf8;">วิธีดาวน์โหลดภาพลงมือถือ:</strong></p>
            <div style="margin-bottom: 8px;">
              <strong>1. แนะนำ (ง่ายที่สุด):</strong> กดปุ่มด้านล่างเพื่อเปิดด้วย <strong>Google Chrome / Safari</strong> แล้วจะดาวน์โหลดได้ทันที 100%
            </div>
            <div>
              <strong>2. หรือแตะค้าง:</strong> ในหน้าต่างดูภาพ ให้ <strong>"แตะค้างที่รูปภาพ"</strong> แล้วเลือก <strong>"บันทึกรูปภาพ"</strong>
            </div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: "🌐 เปิดใน Chrome / Safari ทันที",
        cancelButtonText: "ปิด",
        confirmButtonColor: "#10b981",
        cancelButtonColor: "#4c1d95",
        backdrop: "rgba(9, 5, 20, 0.85)",
      }).then((res) => {
        if (res.isConfirmed) {
          const url = new URL(window.location.href);
          url.searchParams.set("openExternalBrowser", "1");
          window.location.href = url.toString();
        }
      });
      return true;
    }
    return false;
  };

  // Trigger ZIP Download
  const handleDownloadZip = async (
    quality: "original" | "report" | "watermark"
  ) => {
    if (!album) return;
    if (checkLineBrowserAndPrompt()) return;
    setIsDownloadingZip(true);

    try {
      const base = getClientBasePath();
      const targetMediaIds =
        selectedMediaIds.length > 0
          ? selectedMediaIds
          : selectedDateFilter !== "ALL"
          ? activeMediaList.map((m) => m.id)
          : [];

      const res = await fetch(`${base}/api/albums/${album.id}/download-zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaIds: targetMediaIds,
          quality,
        }),
      });

      if (!res.ok) throw new Error("ZIP generation failed");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const dateSuffix =
        selectedDateFilter !== "ALL" && selectedMediaIds.length === 0
          ? `_${selectedDateFilter}`
          : "";
      a.download = `${album.albumCode}${dateSuffix}_${quality.toUpperCase()}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error("Download failed:", err);
      showAlert.error("ดาวน์โหลดล้มเหลว", "เกิดข้อผิดพลาดในการดาวน์โหลด กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsDownloadingZip(false);
    }
  };

  // Download single photo directly to device (mobile-ready with blob & Content-Disposition attachment)
  const handleDownloadSinglePhoto = async (
    media: MediaItem,
    quality: "report" | "watermark" | "original" = "report"
  ) => {
    if (checkLineBrowserAndPrompt()) return;
    setDownloadingMediaId(media.id);
    try {
      const base = getClientBasePath();
      const downloadUrl = `${base}/api/v1/image-proxy/${media.id}?type=${quality}&download=1`;

      const res = await fetch(downloadUrl);
      if (!res.ok) throw new Error("ไม่สามารถดาวน์โหลดไฟล์รูปภาพได้");

      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);

      const ext = quality === "original" ? (media.mimeType === "image/png" ? "png" : "jpg") : "jpg";
      const rawBaseName = (media.fileName || "photo").replace(/\.[^/.]+$/, "");
      const downloadName = quality === "watermark"
        ? `${rawBaseName}_PR.${ext}`
        : quality === "original"
        ? media.fileName
        : `${rawBaseName}_HD.${ext}`;

      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();

      setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
        document.body.removeChild(a);
      }, 1500);

      showAlert.toast("ดาวน์โหลดภาพลงเครื่องเรียบร้อยแล้ว", "success");
    } catch (err: any) {
      console.warn("Direct blob download error, fallback to direct navigation:", err);
      const fallbackUrl = `${getClientBasePath()}/api/v1/image-proxy/${media.id}?type=${quality}&download=1`;
      window.location.href = fallbackUrl;
    } finally {
      setDownloadingMediaId(null);
    }
  };

  // Copy share URL
  const copyShareLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  // Copy Google Drive folder URL
  const copyDriveLink = async () => {
    const validDriveUrl = getValidDriveFolderUrl(album?.driveFolderUrl);
    if (!validDriveUrl) return;
    try {
      await navigator.clipboard.writeText(validDriveUrl);
      setDriveCopySuccess(true);
      showAlert.toast("คัดลอกลิงก์โฟลเดอร์ Google Drive แล้ว", "success");
      setTimeout(() => setDriveCopySuccess(false), 2000);
    } catch {
      showAlert.error("ไม่สามารถคัดลอกลิงก์ Google Drive ได้", "กรุณาลองใหม่อีกครั้ง");
    }
  };

  // Copy news formatted for Facebook / LINE
  const handleCopyNewsForSocial = () => {
    if (!album) return;
    const textToCopy = formatSocialShareText(
      { ...news5w1h, fullNews: newsFullText },
      album.title,
      typeof window !== "undefined" ? window.location.href : "",
      album.eventDate,
      album.driveFolderUrl
    );
    navigator.clipboard.writeText(textToCopy);
    showAlert.toast("คัดลอกข้อความข่าวสำหรับ Facebook/LINE แล้ว", "success");
  };

  // Share formatted message to LINE (Matching exact format: 📢 [คลังภาพกิจกรรม วช.น่าน])
  const handleShareToLine = async () => {
    if (!album) return;
    const currentUrl = typeof window !== "undefined" ? window.location.href : "";
    const shareUrl = currentUrl.includes("openExternalBrowser=1")
      ? currentUrl
      : `${currentUrl}${currentUrl.includes("?") ? "&" : "?"}openExternalBrowser=1`;
    const validDriveUrl = getValidDriveFolderUrl(album.driveFolderUrl);
    const eventDateStr = album.eventDate ? album.eventDate.slice(0, 10) : "";
    const message = `📢 [คลังภาพกิจกรรม วช.น่าน]
📌 ${album.title}
📅 วันที่: ${eventDateStr}
📸 จำนวน: ${album.photoCount} ภาพ
🌐 เปิดดูภาพและดาวน์โหลด:
${shareUrl}${validDriveUrl ? `\n📂 โฟลเดอร์ Google Drive (ต้นฉบับ):\n${validDriveUrl}` : ""}`;

    const textForWebShare = `📢 [คลังภาพกิจกรรม วช.น่าน]
📌 ${album.title}
📅 วันที่: ${eventDateStr}
📸 จำนวน: ${album.photoCount} ภาพ${validDriveUrl ? `\n📂 Google Drive (ต้นฉบับ):\n${validDriveUrl}` : ""}
🌐 เปิดดูภาพและดาวน์โหลด:`;
    const lineWebShareUrl = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(textForWebShare)}`;

    try {
      await navigator.clipboard.writeText(message);
    } catch {
      // ignore
    }
    setLineSharedSuccess(true);
    setTimeout(() => setLineSharedSuccess(false), 3000);

    const isMobile =
      typeof navigator !== "undefined" &&
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    if (isMobile) {
      // On mobile devices, line.me/R/msg/text deep-links cleanly into the LINE app with full text
      const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(message)}`;
      window.location.href = lineUrl;
    } else {
      // On desktop PC, attempt to open LINE PC application or prompt user to paste / use LINE Web Share
      try {
        const lineAppUrl = `line://msg/text/?${encodeURIComponent(message)}`;
        window.location.href = lineAppUrl;
      } catch {
        // ignore
      }

      await npcSwal.fire({
        icon: "success",
        title: "คัดลอกข้อความสรุปเข้าคลิปบอร์ดแล้ว! 📋",
        html: `
          <div style="text-align: left; font-size: 13px; line-height: 1.6; color: #f1f5f9; background: rgba(255,255,255,0.06); padding: 14px; border-radius: 16px; border: 1px solid rgba(16,185,129,0.3); margin-top: 10px;">
            <p style="color: #34d399; font-weight: bold; margin-bottom: 6px;">✅ คัดลอกข้อความสรุปพร้อมลิงก์เรียบร้อยแล้ว</p>
            <p style="color: #cbd5e1; font-size: 12px; margin-bottom: 10px;">
              เปิดห้องแชทกลุ่ม LINE บนคอมพิวเตอร์ แล้วกด <strong>Ctrl + V (วาง)</strong> และกดส่งได้ทันที หรือคลิกเลือกวิธีการแชร์ด้านล่าง:
            </p>
            <div style="background: #0f172a; color: #e2e8f0; font-size: 12px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.15); white-space: pre-wrap; font-family: inherit; line-height: 1.6; user-select: all;">${message}</div>
            
            <div style="margin-top: 12px; display: flex; flex-direction: column; gap: 8px;">
              <a href="line://msg/text/?${encodeURIComponent(message)}" style="display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 16px; background: #06c755; color: white; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 13px; box-shadow: 0 4px 12px rgba(6,199,85,0.3);">
                💬 เปิดโปรแกรม LINE บนคอมพิวเตอร์
              </a>
              <a href="${lineWebShareUrl}" target="_blank" rel="noopener noreferrer" style="display: flex; align-items: center; justify-content: center; gap: 6px; padding: 9px 16px; background: rgba(255,255,255,0.08); color: #38bdf8; border: 1px solid rgba(56,189,248,0.4); border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 12px;">
                🌐 แชร์ลิงก์อัลบั้มผ่าน LINE Web Share (พร้อมหัวข้อและพรีวิว)
              </a>
            </div>
          </div>
        `,
        confirmButtonText: "เข้าใจแล้ว / ปิดหน้าต่าง",
        confirmButtonColor: "#ec4899",
      });
    }
  };

  const MAX_ADD_PREVIEW_THUMBS = 24;

  const handleSelectMoreFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileArr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (fileArr.length === 0) return;

    setAddPhotosFiles((prev) => [...prev, ...fileArr]);
    setAddPhotosPreviewUrls((prev) => {
      const remainingSlots = Math.max(0, MAX_ADD_PREVIEW_THUMBS - prev.length);
      if (remainingSlots === 0) return prev;
      const newUrls = fileArr
        .slice(0, remainingSlots)
        .map((f) => URL.createObjectURL(f));
      return [...prev, ...newUrls];
    });
  };

  const handleSubmitAddPhotos = async () => {
    if (!album || addPhotosFiles.length === 0) return;
    setIsUploadingMore(true);
    setUploadProgressPercent(0);
    setUploadProgressText(`กำลังเตรียมอัปโหลด ${addPhotosFiles.length} รูปภาพ...`);

    try {
      const totalFiles = addPhotosFiles.length;
      let uploadedCount = 0;
      const failedFiles: string[] = [];
      const base = getClientBasePath();

      for (let i = 0; i < totalFiles; i++) {
        const file = addPhotosFiles[i];
        const currentFileNum = i + 1;
        const percent = Math.round(((currentFileNum - 1) / totalFiles) * 100);
        setUploadProgressPercent(percent);

        setUploadProgressText(
          `กำลังอัปโหลดรูปที่ ${currentFileNum}/${totalFiles} (${file.name})...`
        );

        let fileUploaded = false;
        let lastErrorMsg = "";

        // Auto-retry up to 3 times per file on timeout or server busy
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            if (attempt > 1) {
              setUploadProgressText(
                `รูปที่ ${currentFileNum}/${totalFiles}: กำลังลองใหม่อีกครั้ง (รอบที่ ${attempt})...`
              );
              await new Promise((r) => setTimeout(r, 1500));
            }

            const formData = new FormData();
            formData.append("files", file);
            // Run AI tagging only for the first 2 photos if album has no tags yet
            formData.append("runAiTagging", i < 2 ? "true" : "false");
            formData.append("sendLineNotify", "false");

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 90000); // 90s safety timeout

            const res = await fetch(`${base}/api/albums/${album.id}/upload`, {
              method: "POST",
              body: formData,
              signal: controller.signal,
            });
            clearTimeout(timeoutId);

            const contentType = res.headers.get("content-type") || "";
            let data: any;
            if (contentType.includes("application/json")) {
              data = await res.json();
            } else {
              throw new Error(`HTTP ${res.status}: เซิร์ฟเวอร์ใช้เวลาตอบสนองนานเกินกำหนด`);
            }

            if (!res.ok || !data.success) {
              throw new Error(data.error || `เกิดข้อผิดพลาดในการอัปโหลดรูปที่ ${currentFileNum}`);
            }

            fileUploaded = true;
            uploadedCount++;
            break;
          } catch (err: any) {
            lastErrorMsg = err?.message || "การเชื่อมต่อขัดข้อง";
            console.warn(`[Upload] Attempt ${attempt} failed for file ${file.name}:`, err);
          }
        }

        if (!fileUploaded) {
          failedFiles.push(file.name);
          console.error(`[Upload] Failed to upload ${file.name} after 3 attempts: ${lastErrorMsg}`);
        }

        // Update progress after finishing current file
        setUploadProgressPercent(Math.round((currentFileNum / totalFiles) * 100));
      }

      setUploadProgressPercent(100);

      if (failedFiles.length === 0) {
        showAlert.success(
          "เพิ่มรูปภาพสำเร็จ",
          `เพิ่มรูปภาพเข้าสู่กิจกรรมเรียบร้อยแล้วทั้งหมด ${uploadedCount} รูป!`
        );
      } else if (uploadedCount > 0) {
        showAlert.warning(
          "เพิ่มรูปภาพสำเร็จบางส่วน",
          `บันทึกรูปภาพได้ ${uploadedCount} รูป (ไม่สำเร็จ ${failedFiles.length} รูป: ${failedFiles.slice(0, 3).join(", ")}${failedFiles.length > 3 ? "..." : ""})`
        );
      } else {
        showAlert.error(
          "ไม่สามารถอัปโหลดรูปภาพได้",
          `ไม่สามารถอัปโหลดรูปภาพได้ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ตหรือลดขนาดไฟล์แล้วลองใหม่อีกครั้ง`
        );
      }

      setIsAddPhotosModalOpen(false);
      addPhotosPreviewUrls.forEach((u) => URL.revokeObjectURL(u));
      setAddPhotosPreviewUrls([]);
      setAddPhotosFiles([]);
      await loadAlbum();
    } catch (err: any) {
      showAlert.error("ข้อผิดพลาด", err.message || "เกิดข้อผิดพลาดในการเชื่อมต่อ");
    } finally {
      setIsUploadingMore(false);
      setUploadProgressText("");
      setUploadProgressPercent(0);
    }
  };

  const formatThaiDate = (dateStr: string) => {
    const d = normalizeBuddhistEraDate(new Date(dateStr));
    const months = [
      "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
      "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
    ];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
  };

  const formatMb = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    if (mb >= 1000) return `${(mb / 1024).toFixed(2)} GB`;
    return `${mb.toFixed(1)} MB`;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#080D1A] flex flex-col items-center justify-center text-slate-400">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-400 mb-3" />
        <p className="text-sm">กำลังเปิดคลังภาพกิจกรรม...</p>
      </div>
    );
  }

  if (!album) {
    return (
      <div className="min-h-screen bg-[#080D1A] flex flex-col items-center justify-center p-4 text-center">
        <h2 className="text-xl font-bold text-white mb-2">ไม่พบคลังภาพนี้</h2>
        <p className="text-xs text-slate-400 mb-6">
          อัลบั้มรหัส {albumCode} อาจถูกย้ายหรือยังไม่ได้รับการเผยแพร่
        </p>
        <Link
          href="/"
          className="rounded-xl bg-slate-800 px-5 py-2.5 text-xs font-semibold text-cyan-400 hover:bg-slate-700"
        >
          กลับหน้าหลัก
        </Link>
      </div>
    );
  }

  const isUnlinked =
    !album.projectId &&
    (album.albumType === AlbumType.ROUTINE ||
      album.albumType === AlbumType.ADHOC ||
      album.albumType === AlbumType.PORTFOLIO);

  const renderMediaCard = (media: MediaItem) => {
    const isSelected = selectedMediaIds.includes(media.id);
    const mediaDateKey = getMediaDateKey(media);
    const dateChip = mediaDateKey !== "no-date" ? formatThaiDateShort(mediaDateKey) : null;

    return (
      <div
        key={media.id}
        className={`group relative rounded-3xl overflow-hidden border transition-all duration-300 bg-[#130A2E]/90 flex flex-col ${
          isSelected
            ? "border-pink-500 shadow-xl shadow-pink-500/20 ring-1 ring-pink-500"
            : "border-purple-800/30 hover:border-pink-500/40 hover:shadow-lg hover:shadow-purple-500/15"
        }`}
      >
        {/* Photo Image Aspect */}
        <div
          onClick={() => setActiveLightboxMedia(media)}
          className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-[#0F0728]"
        >
          <img
            src={formatMediaUrl(media.thumbnailWebpUrl || media.reportReadyJpgUrl, media.id, "thumb")}
            alt={media.fileName}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={(e) => {
              const target = e.currentTarget;
              const proxyUrl = `${getClientBasePath()}/api/v1/image-proxy/${media.id}?type=thumb`;
              if (!target.src.includes(`/api/v1/image-proxy/${media.id}`)) {
                target.src = proxyUrl;
              }
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity" />

          {/* Badges container */}
          <div className="absolute left-2.5 top-2.5 z-10 flex flex-col gap-1.5 items-start">
            {media.isFeatured && (
              <div className="flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-md shadow-pink-500/40">
                <Sparkles className="h-3 w-3" />
                <span>รูปเด่น 5 บท</span>
              </div>
            )}
            {dateChip && (
              <div className="flex items-center gap-1 rounded-full bg-[#12072D]/90 backdrop-blur-md px-2.5 py-0.5 text-[9px] font-semibold text-purple-200 border border-purple-700/50 shadow-sm">
                <Calendar className="h-2.5 w-2.5 text-pink-400" />
                <span>{dateChip}</span>
              </div>
            )}
          </div>

          {/* Checkbox Trigger */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              toggleSelectMedia(media.id);
            }}
            className="absolute right-2.5 top-2.5 z-20 cursor-pointer rounded-full bg-black/60 p-1.5 text-white backdrop-blur-md transition-transform active:scale-90"
          >
            {isSelected ? (
              <CheckSquare className="h-5 w-5 text-pink-400 fill-pink-950" />
            ) : (
              <Square className="h-5 w-5 text-purple-300" />
            )}
          </div>
        </div>

        {/* Photo Meta and AI Caption */}
        <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between text-xs">
          <div>
            <p className="line-clamp-2 text-purple-100 text-xs font-medium">
              {media.aiCaption || media.fileName}
            </p>
            <div className="mt-1 flex items-center gap-2 text-[10px] text-purple-400/80">
              <span>{media.width}x{media.height}</span>
              <span>•</span>
              <span>{media.cameraModel || "กล้องดิจิทัล"}</span>
            </div>
          </div>

          {/* Card Footer: Click to View & Download in Lightbox + Quick Move */}
          <div className="flex items-center justify-between pt-2 border-t border-purple-900/40 text-[11px] text-purple-300">
            <button
              type="button"
              onClick={() => setActiveLightboxMedia(media)}
              className="flex items-center gap-1 font-semibold text-purple-200 hover:text-pink-300 transition-colors cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5 text-pink-400" />
              <span>ดูภาพ / โหลด</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openMoveModalForSingle(media);
              }}
              className="flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-900/60 hover:text-white transition-all active:scale-95 shadow-sm"
              title="ย้ายรูปภาพนี้ไปยังอัลบั้มอื่น"
            >
              <FolderInput className="h-3 w-3 text-cyan-400" />
              <span>ย้ายอัลบั้ม</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const { news: news5w1h, fullText: newsFullText, hasStructuredNews } = parseNewsDescription(
    album?.description,
    album
      ? {
          title: album.title,
          eventDate: album.eventDate,
          divisionName: album.divisionName,
          departmentName: album.departmentName || undefined,
        }
      : undefined
  );

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(
    typeof window !== "undefined" ? window.location.href : ""
  )}`;

  return (
    <div className="min-h-screen bg-transparent flex flex-col pb-32">
      {/* LINE In-App Browser Warning & One-Click Chrome/Safari Launcher */}
      {isLineBrowser && (
        <div className="sticky top-0 z-50 bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 text-white px-4 py-3 shadow-2xl backdrop-blur-md border-b border-emerald-400/40">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm">
              <span className="text-xl shrink-0">📱</span>
              <div>
                <span className="font-bold">กำลังเปิดในแอป LINE:</span>
                <span className="text-emerald-100 ml-1">
                  LINE บล็อกการบันทึกไฟล์ แนะนำให้เปิดด้วย Chrome / Safari เพื่อดาวน์โหลดภาพลงมือถือได้ทันที
                </span>
              </div>
            </div>
            <button
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.set("openExternalBrowser", "1");
                window.location.href = url.toString();
              }}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 rounded-full bg-white text-emerald-800 font-bold px-4 py-2 text-xs shadow-md hover:bg-emerald-50 active:scale-95 transition-all shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5 text-emerald-700" />
              <span>เปิดด้วย Chrome / Safari ทันที</span>
            </button>
          </div>
        </div>
      )}

      {/* Navbar */}
      <Navbar onQuickUploadClick={() => setIsAddPhotosModalOpen(true)} />

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Back Link */}
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-purple-300 hover:text-pink-300 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>กลับสู่หน้ารายการคลังภาพ</span>
          </Link>
        </div>

        {/* Album Header Banner */}
        <section className="rounded-3xl border border-purple-800/40 bg-gradient-to-br from-[#160B3A]/95 via-[#1C0D4A]/85 to-[#0F0728]/95 p-6 sm:p-8 shadow-2xl relative overflow-hidden backdrop-blur-xl">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              {/* Classification Badges */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-pink-300 bg-[#1E0F48] px-3 py-1 rounded-full border border-pink-500/30 shadow-sm">
                  {album.albumCode}
                </span>

                {album.albumType === AlbumType.PROJECT ? (
                  <div className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-600 px-3.5 py-1 text-xs font-bold text-white shadow-md shadow-pink-500/30 border border-pink-400/30">
                    <span>โครงการตามแผน: {album.project?.projectCode}</span>
                    <span className="text-pink-100">• รายงาน 5 บท</span>
                  </div>
                ) : album.albumType === AlbumType.ROUTINE ? (
                  <div className="rounded-full bg-gradient-to-r from-cyan-600 to-teal-600 px-3.5 py-1 text-xs font-bold text-white shadow-md shadow-cyan-500/30 border border-cyan-400/30">
                    งานประจำ • หน้าเสาธง
                  </div>
                ) : album.albumType === AlbumType.ADHOC ? (
                  <div className="rounded-full bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-1 text-xs font-bold text-white shadow-md shadow-amber-500/30 border border-amber-400/30">
                    งานเฉพาะกิจ
                  </div>
                ) : (
                  <div className="rounded-full bg-gradient-to-r from-purple-600 to-indigo-600 px-3.5 py-1 text-xs font-bold text-white shadow-md shadow-purple-500/30 border border-purple-400/30">
                    คลังภาพ PR วิทยาลัย
                  </div>
                )}

                <span className="text-xs text-purple-300/80">
                  ภาคเรียนที่ {album.semester}/{album.academicYear}
                </span>
              </div>

              {/* Album Title */}
              <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                {album.title}
              </h1>

              {/* Synthesized PR News Story Prose (ความเรียงข่าวประชาสัมพันธ์) */}
              {newsFullText ? (
                <div className="rounded-2xl border border-purple-800/40 bg-[#140A32]/80 p-4 text-xs sm:text-sm text-purple-100/90 leading-relaxed font-light space-y-2 backdrop-blur-md shadow-inner text-justify">
                  {newsFullText.split("\n\n").map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              ) : album.description && !album.description.includes("<!--5W1H_NEWS_JSON:") ? (
                <p className="text-xs sm:text-sm text-purple-200/80 leading-relaxed font-light">
                  {album.description}
                </p>
              ) : null}

              {/* Meta details */}
              <div className="flex flex-wrap items-center gap-4 text-xs text-purple-300/80 pt-1">
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-pink-400" />
                  {formatThaiDate(album.eventDate)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Building className="h-4 w-4 text-purple-400" />
                  {album.divisionName}
                  {album.departmentName ? ` (${album.departmentName})` : ""}
                </span>
                <span className="flex items-center gap-1.5">
                  <ImageIcon className="h-4 w-4 text-cyan-400" />
                  {album.photoCount} รูปภาพ ({formatMb(album.totalSizeBytes)})
                </span>
              </div>

              {/* Shared Drive Path & Share Actions */}
              {(() => {
                const validDriveUrl = getValidDriveFolderUrl(album.driveFolderUrl);
                if (!album.drivePathDisplay && !validDriveUrl) return null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#11072B]/80 p-2.5 text-[11px] font-mono text-purple-300 border border-purple-800/50">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <HardDrive className="h-4 w-4 text-cyan-400 shrink-0" />
                      <span className="text-purple-400/70 shrink-0">Google Drive:</span>
                      {validDriveUrl ? (
                        <a
                          href={validDriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/40 truncate font-semibold"
                          title={validDriveUrl}
                        >
                          {album.drivePathDisplay || validDriveUrl}
                        </a>
                      ) : (
                        <span className="text-cyan-300 truncate font-semibold">
                          {album.drivePathDisplay}
                        </span>
                      )}
                    </div>

                    {validDriveUrl && (
                      <div className="flex items-center gap-1.5 shrink-0 font-sans">
                        <button
                          type="button"
                          onClick={copyDriveLink}
                          className="flex items-center gap-1 rounded-full border border-blue-500/40 bg-blue-500/15 px-2.5 py-1 text-[10px] font-bold text-blue-200 hover:bg-blue-500/25 transition-colors"
                          title="คัดลอกลิงก์โฟลเดอร์ Google Drive"
                        >
                          {driveCopySuccess ? (
                            <>
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                              <span className="text-emerald-300">คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>คัดลอกลิงก์</span>
                            </>
                          )}
                        </button>
                        <a
                          href={validDriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25 transition-colors"
                          title="เปิดโฟลเดอร์ Google Drive ในแท็บใหม่"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>เปิด Drive</span>
                        </a>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Quick Actions Panel */}
            <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
              {/* Add More Photos Button (Collaborative Mobile Upload) */}
              <button
                onClick={() => setIsAddPhotosModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 transition-all shadow-lg shadow-pink-500/25 active:scale-95"
              >
                <Plus className="h-4 w-4" />
                <span>+ เพิ่มรูปภาพเข้าอัลบั้มนี้</span>
              </button>

              {/* Share to LINE Button */}
              <button
                onClick={() => setIsLineModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-full border border-emerald-500/40 bg-gradient-to-r from-emerald-500/20 to-teal-500/25 px-4 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/35 transition-all shadow-md shadow-emerald-500/10 active:scale-95"
                title="พรีวิวการ์ด LINE Flex และเลือกช่องทางแชร์สรุปเข้ากลุ่ม"
              >
                <MessageSquare className="h-4 w-4 text-emerald-400" />
                <span>แชร์สรุปเข้ากลุ่ม LINE</span>
              </button>

              {/* QR Code Button for 5-Chapter Report */}
              <button
                onClick={() => setIsQrModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-full border border-pink-500/40 bg-gradient-to-r from-pink-500/15 to-purple-500/20 px-4 py-2.5 text-xs font-bold text-pink-300 hover:bg-pink-500/30 transition-all shadow-md shadow-pink-500/10"
              >
                <QrCode className="h-4 w-4 text-pink-400" />
                <span>QR Code แนบรายงาน 5 บท</span>
              </button>

              {/* Retroactive Link Button */}
              {isUnlinked && (
                <button
                  onClick={() => setIsLinkModalOpen(true)}
                  className="flex items-center justify-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/30 transition-all"
                >
                  <LinkIcon className="h-4 w-4 text-amber-400" />
                  <span>ผูกโครงการ SmartFlow</span>
                </button>
              )}

              {/* Share URL Button */}
              <button
                onClick={copyShareLink}
                className="flex items-center justify-center gap-2 rounded-full border border-purple-800/40 bg-[#160B3A]/70 px-4 py-2.5 text-xs font-semibold text-purple-200 hover:bg-[#231254] transition-colors"
              >
                {copySuccess ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span className="text-emerald-300">คัดลอกลิงก์แล้ว!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4 text-purple-400" />
                    <span>แชร์คลังภาพ</span>
                  </>
                )}
              </button>

              {/* Share Google Drive Link Button */}
              {getValidDriveFolderUrl(album.driveFolderUrl) && (
                <button
                  onClick={copyDriveLink}
                  className="flex items-center justify-center gap-2 rounded-full border border-blue-500/40 bg-blue-500/15 px-4 py-2.5 text-xs font-bold text-blue-200 hover:bg-blue-500/25 transition-colors"
                  title="คัดลอกลิงก์โฟลเดอร์ Google Drive ที่เก็บไฟล์ต้นฉบับ"
                >
                  {driveCopySuccess ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span className="text-emerald-300">คัดลอกลิงก์ Drive แล้ว!</span>
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-4 w-4 text-blue-400" />
                      <span>แชร์ลิงก์ Google Drive</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 5W1H PR NEWS BULLETIN & HIGHLIGHTS CARD */}
        <section className="rounded-3xl border border-purple-800/60 bg-[#13072E]/90 p-5 sm:p-6 text-xs space-y-4 backdrop-blur-xl shadow-2xl animate-in fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-800/50 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-pink-500 to-rose-500 text-white shadow-md shadow-pink-500/25">
                <Newspaper className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-bold text-white text-sm sm:text-base flex items-center gap-2">
                  <span>ข่าวประชาสัมพันธ์และรายงานกิจกรรม (PR News Bulletin)</span>
                  <span className="rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-2 py-0.5 text-[10px] font-bold">
                    หลัก 5W1H
                  </span>
                </h3>
                <p className="text-[11px] text-purple-300/80">
                  โครงสร้างข่าวสารสำหรับรายงานผู้บริหาร เผยแพร่เว็บไซต์ และจัดทำข่าวแผ่นเดียว
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleCopyNewsForSocial}
                className="flex items-center gap-1.5 rounded-full border border-purple-700 bg-purple-900/60 px-3.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-800 hover:text-white transition-all shadow-sm"
                title="คัดลอกเนื้อหาข่าวพร้อมอีโมจิสำหรับโพสต์ Facebook หรือ LINE"
              >
                <Copy className="h-3.5 w-3.5 text-pink-400" />
                <span>คัดลอกข่าว (Facebook/LINE)</span>
              </button>
            </div>
          </div>

          {/* 5W1H Structured Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-purple-800/40 bg-[#1A0E44]/70 p-3 space-y-1">
              <div className="text-[10px] font-bold text-pink-300 uppercase tracking-wider flex items-center gap-1">
                <span>👤 ใคร (Who)</span>
              </div>
              <p className="text-white text-xs leading-relaxed line-clamp-2">
                {news5w1h.who || "-"}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-800/40 bg-[#1A0E44]/70 p-3 space-y-1">
              <div className="text-[10px] font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1">
                <span>🎯 ทำอะไร (What)</span>
              </div>
              <p className="text-white text-xs leading-relaxed line-clamp-2">
                {news5w1h.what || "-"}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-800/40 bg-[#1A0E44]/70 p-3 space-y-1">
              <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                <span>📍 ที่ไหน (Where)</span>
              </div>
              <p className="text-white text-xs leading-relaxed line-clamp-2">
                {news5w1h.where || "-"}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-800/40 bg-[#1A0E44]/70 p-3 space-y-1">
              <div className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1">
                <span>📅 เมื่อไร (When)</span>
              </div>
              <p className="text-white text-xs leading-relaxed line-clamp-2">
                {news5w1h.when || "-"}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-800/40 bg-[#1A0E44]/70 p-3 space-y-1 sm:col-span-2 lg:col-span-1">
              <div className="text-[10px] font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1">
                <span>💡 เพื่ออะไร / วัตถุประสงค์ (Why)</span>
              </div>
              <p className="text-white text-xs leading-relaxed line-clamp-2">
                {news5w1h.why || "-"}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-800/40 bg-[#1A0E44]/70 p-3 space-y-1 sm:col-span-2 lg:col-span-1">
              <div className="text-[10px] font-bold text-rose-300 uppercase tracking-wider flex items-center gap-1">
                <span>🌟 อย่างไร / ผลลัพธ์ (How)</span>
              </div>
              <p className="text-white text-xs leading-relaxed line-clamp-2">
                {news5w1h.how || "-"}
              </p>
            </div>
          </div>

          {/* Full News Story */}
          {newsFullText && (
            <div className="rounded-2xl border border-purple-800/40 bg-[#150836]/90 p-3.5 sm:p-4 text-xs text-purple-200/90 leading-relaxed font-light space-y-2 text-justify">
              <div className="font-bold text-white flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-pink-400" />
                <span>เนื้อหาข่าวประชาสัมพันธ์ฉบับเต็ม:</span>
              </div>
              {newsFullText.split("\n\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          )}
        </section>

        {/* Multi-Selection Control Toolbar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-800/40 bg-[#140A32]/80 p-3.5 sm:px-5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-purple-300/70 mr-1">การเลือกภาพ:</span>
            <button
              onClick={selectAll}
              className="flex items-center gap-1.5 rounded-full border border-purple-700/50 bg-[#1D0E44] px-3.5 py-1.5 font-medium text-purple-200 hover:bg-[#291460] hover:text-white transition-colors"
            >
              <CheckSquare className="h-3.5 w-3.5 text-pink-400" />
              <span>
                {selectedDateFilter === "ALL"
                  ? `เลือกทั้งหมด (${album.mediaFiles.length})`
                  : `เลือกเฉพาะวันที่นี้ (${activeMediaList.length})`}
              </span>
            </button>
            <button
              onClick={selectFeaturedOnly}
              className="flex items-center gap-1.5 rounded-full border border-purple-700/50 bg-[#1D0E44] px-3.5 py-1.5 font-medium text-pink-300 hover:bg-[#291460] transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5 text-pink-400" />
              <span>เลือกเฉพาะรูปเด่น (รายงาน 5 บท)</span>
            </button>
            {selectedMediaIds.length > 0 && (
              <button
                onClick={clearSelection}
                className="text-xs text-purple-400 hover:text-white px-2 py-1 transition-colors"
              >
                ล้างการเลือก ({selectedMediaIds.length})
              </button>
            )}
          </div>

          <div className="text-xs text-pink-300 font-semibold">
            เลือกแล้ว {selectedMediaIds.length} / {album.mediaFiles.length} รูป
          </div>
        </section>

        {/* Date Filter & Grouping Bar (สำหรับอัลบั้มงานประจำ หรืออัลบั้มที่มีรูปหลายวันที่) */}
        {dateGroups.length > 0 && (
          <section className="space-y-3.5 rounded-3xl border-2 border-purple-500/40 bg-gradient-to-b from-[#1E0E48]/95 to-[#13072E]/95 p-4 sm:p-5 shadow-2xl backdrop-blur-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-purple-200">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-pink-500/30 to-purple-600/35 border border-pink-500/60 flex items-center justify-center text-pink-300 shadow-sm">
                  <Calendar className="h-4 w-4 text-pink-400" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-white text-sm sm:text-base tracking-tight">
                    แยกตามวันที่อัปโหลดกิจกรรม
                  </span>
                  <span className="rounded-full bg-pink-500/20 border border-pink-500/40 text-pink-300 text-[11px] font-bold px-2 py-0.5">
                    {dateGroups.length} วันที่
                  </span>
                </div>
              </div>

              {/* View Mode Switcher */}
              {dateGroups.length > 1 && (
                <div className="flex items-center gap-1 bg-[#160838] p-1 rounded-full border border-purple-600/50 self-start sm:self-auto text-[11px] shadow-inner">
                  <button
                    onClick={() => setIsGroupedByDate(true)}
                    className={`px-3.5 py-1.5 rounded-full transition-all font-semibold ${
                      isGroupedByDate
                        ? "bg-gradient-to-r from-pink-500 to-rose-600 text-white font-bold shadow-md shadow-pink-500/30"
                        : "text-purple-300 hover:text-white"
                    }`}
                  >
                    แยกกลุ่มตามวัน
                  </button>
                  <button
                    onClick={() => setIsGroupedByDate(false)}
                    className={`px-3.5 py-1.5 rounded-full transition-all font-semibold ${
                      !isGroupedByDate
                        ? "bg-gradient-to-r from-pink-500 to-rose-600 text-white font-bold shadow-md shadow-pink-500/30"
                        : "text-purple-300 hover:text-white"
                    }`}
                  >
                    แสดงตารางรวม
                  </button>
                </div>
              )}
            </div>

            {/* Date Pills Tabs */}
            {dateGroups.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1.5 pt-1 scrollbar-thin scrollbar-thumb-purple-800/50">
                <button
                  onClick={() => setSelectedDateFilter("ALL")}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold shrink-0 transition-all ${
                    selectedDateFilter === "ALL"
                      ? "bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 text-white shadow-lg shadow-pink-500/30 ring-2 ring-pink-400"
                      : "bg-[#251052] text-purple-200 hover:text-white border border-purple-500/40 hover:border-pink-400 hover:bg-[#321568]"
                  }`}
                >
                  <span>🌟 ทุกวันที่ ({album.mediaFiles.length} รูป)</span>
                </button>

                {dateGroups.map((group) => {
                  const isActive = selectedDateFilter === group.dateKey;
                  return (
                    <button
                      key={group.dateKey}
                      onClick={() => setSelectedDateFilter(group.dateKey)}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold shrink-0 transition-all ${
                        isActive
                          ? "bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 text-white shadow-lg shadow-pink-500/30 ring-2 ring-pink-400"
                          : "bg-[#251052] text-purple-200 hover:text-white border border-purple-500/40 hover:border-pink-400 hover:bg-[#321568]"
                      }`}
                    >
                      <Calendar className="h-3.5 w-3.5 text-pink-300" />
                      <span>{group.thaiShort}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                          isActive
                            ? "bg-black/35 text-white"
                            : "bg-purple-950/70 text-purple-200 border border-purple-700/50"
                        }`}
                      >
                        {group.items.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Render Photos by Date Group or Flat Grid */}
        {isGroupedByDate ? (
          <div className="space-y-10">
            {(selectedDateFilter === "ALL"
              ? dateGroups
              : dateGroups.filter((g) => g.dateKey === selectedDateFilter)
            ).map((group) => {
              const groupSelectedCount = group.items.filter((m) =>
                selectedMediaIds.includes(m.id)
              ).length;
              const isAllGroupSelected =
                groupSelectedCount === group.items.length && group.items.length > 0;

              return (
                <section key={group.dateKey} className="space-y-4">
                  {/* High-Contrast Standout Date Header Banner */}
                  <div className="relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-[#2D125A] via-[#240C49] to-[#1C083C] p-4 sm:p-5 border-2 border-purple-500/50 border-l-[6px] border-l-pink-500 shadow-2xl shadow-purple-950/80 backdrop-blur-md">
                    {/* Top hairline gradient glow */}
                    <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-pink-500 via-purple-400 to-transparent pointer-events-none" />

                    <div className="flex items-center gap-3.5 min-w-0">
                      {/* Vibrant Glowing Calendar Icon */}
                      <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-pink-500/40 border border-white/20">
                        <Calendar className="h-6 w-6 text-white drop-shadow-sm" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-base sm:text-xl font-extrabold text-white tracking-tight drop-shadow-sm">
                            {group.thaiHeading}
                          </h2>
                          <span className="rounded-full bg-gradient-to-r from-pink-500 to-rose-600 text-white px-3 py-0.5 text-xs font-black shadow-md shadow-pink-500/30 tracking-wide">
                            {group.items.length} รูป
                          </span>
                        </div>
                        <p className="text-xs text-pink-200/90 font-medium mt-0.5 flex items-center gap-1.5">
                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-pink-400 animate-pulse" />
                          ภาพกิจกรรมประจำวันที่ {group.thaiShort}
                        </p>
                      </div>
                    </div>

                    {/* Quick Action: Select / Deselect All Photos in this Day */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => toggleSelectDateGroup(group.dateKey)}
                        className={`flex items-center gap-2 rounded-xl sm:rounded-2xl border-2 px-4 py-2.5 text-xs sm:text-sm font-bold transition-all shadow-md active:scale-95 ${
                          isAllGroupSelected
                            ? "border-pink-400 bg-gradient-to-r from-pink-500 to-rose-600 text-white shadow-lg shadow-pink-500/40"
                            : "border-purple-400/50 bg-[#1D0C42] text-white hover:border-pink-400 hover:bg-pink-600 hover:shadow-lg hover:shadow-pink-500/30 group"
                        }`}
                      >
                        {isAllGroupSelected ? (
                          <>
                            <CheckSquare className="h-4 w-4 text-white" />
                            <span>ยกเลิกเลือกวันนี้ ({group.items.length})</span>
                          </>
                        ) : (
                          <>
                            <Square className="h-4 w-4 text-purple-300 group-hover:text-white" />
                            <span>เลือกทั้งหมดในวันนี้ ({group.items.length})</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Photo Grid for this Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {group.items.map((media) => renderMediaCard(media))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          /* Flat Grid Mode */
          <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {activeMediaList.map((media) => renderMediaCard(media))}
          </section>
        )}
      </main>

      {/* SMART DOWNLOAD FLOATING ACTION BAR (Only visible when user explicitly selects photos) */}
      {selectedMediaIds.length > 0 && (
        <div className="fixed bottom-6 inset-x-0 z-40 flex justify-center px-4 pointer-events-none animate-in slide-in-from-bottom-5 duration-300">
          <div className="pointer-events-auto flex flex-col sm:flex-row items-center gap-3 rounded-3xl border-2 border-pink-500/50 bg-[#13072E]/95 p-3.5 sm:px-6 shadow-2xl backdrop-blur-2xl max-w-4xl w-full">
            <div className="flex items-center gap-2.5 text-xs">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-tr from-pink-500 to-rose-500 text-white shadow-md shadow-pink-500/30">
                <Download className="h-4 w-4" />
              </div>
              <div>
                <div className="font-bold text-white text-xs sm:text-sm">
                  ดาวน์โหลดแบบสมาร์ท (Smart Download)
                </div>
                <div className="text-[11px] text-pink-300 font-medium">
                  เลือกไว้ {selectedMediaIds.length} รูปภาพ
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-purple-800/80 hidden sm:block" />

            {/* 4 Action Options */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full sm:flex-1">
              {/* Option 1: Original Master */}
              <button
                onClick={() => handleDownloadZip("original")}
                disabled={isDownloadingZip}
                className="flex items-center justify-center gap-1.5 rounded-full border border-pink-500/60 bg-[#1F0F4C] px-3 py-2 text-xs font-bold text-pink-200 hover:border-pink-400 hover:text-white transition-all disabled:opacity-50"
              >
                <span>💎 ต้นฉบับ</span>
              </button>

              {/* Option 2: Report-Ready HD (Optimized for 5 Chapters) - Sunset Gradient */}
              <button
                onClick={() => handleDownloadZip("report")}
                disabled={isDownloadingZip}
                className="flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 px-3 py-2 text-xs font-bold text-white shadow-lg shadow-pink-500/30 hover:shadow-pink-500/50 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>📄 รายงาน 5 บท</span>
              </button>

              {/* Option 3: Watermarked PR Ready */}
              <button
                onClick={() => handleDownloadZip("watermark")}
                disabled={isDownloadingZip}
                className="flex items-center justify-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/40 transition-all disabled:opacity-50"
              >
                <span>🏷️ ติดโลโก้ PR</span>
              </button>

              {/* Option 4: Move Selected Photos */}
              <button
                onClick={openMoveModalForSelected}
                className="flex items-center justify-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/35 hover:text-white transition-all active:scale-95 shadow-sm"
                title="ย้ายรูปภาพที่เลือกไปยังอัลบั้มอื่น"
              >
                <FolderInput className="h-3.5 w-3.5 text-amber-300" />
                <span>📦 ย้ายไปอัลบั้มอื่น</span>
              </button>
            </div>

            {isDownloadingZip && (
              <div className="flex items-center gap-1.5 text-xs text-pink-300 animate-pulse">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>กำลังสร้าง ZIP...</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* LIGHTBOX PREVIEW MODAL WITH SLIDE/SWIPE & DIRECT DOWNLOAD */}
      {activeLightboxMedia && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-2 sm:p-5 backdrop-blur-md animate-in fade-in overflow-y-auto overflow-x-hidden w-full max-w-full">
          {/* Top Left: Photo Index Counter & Date Badge */}
          <div className="fixed top-3 left-3 sm:top-4 sm:left-4 z-50 rounded-full bg-[#1F0F4C]/90 px-3.5 py-1.5 sm:py-2 text-xs font-mono font-bold text-pink-300 border border-purple-700/50 backdrop-blur-md shadow-lg flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-pink-400 animate-pulse" />
            <span>
              ภาพที่ {currentMediaIndex + 1} จาก {totalMediaCount}
            </span>
            {formatThaiDateShort(getMediaDateKey(activeLightboxMedia)) !== "ไม่ระบุวันที่" && (
              <>
                <span className="text-purple-500">•</span>
                <span className="text-purple-200 font-sans font-medium">
                  {formatThaiDateShort(getMediaDateKey(activeLightboxMedia))}
                </span>
              </>
            )}
          </div>

          {/* Top Right: Close Button */}
          <button
            onClick={() => setActiveLightboxMedia(null)}
            className="fixed top-3 right-3 sm:top-4 sm:right-4 z-50 rounded-full bg-[#1F0F4C]/90 p-2 sm:p-2.5 text-white hover:bg-pink-600 transition-colors shadow-lg border border-purple-700/50"
            aria-label="ปิดหน้าต่างรูปภาพ"
            title="ปิดหน้าต่างรูปภาพ (Esc)"
          >
            <X className="h-5 w-5 sm:h-6 sm:w-6" />
          </button>

          <div className="relative max-w-4xl w-full my-auto flex flex-col items-center">
            {/* Image Preview Area with Centered Navigation Arrows & Touch Swipe Support */}
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative w-full flex items-center justify-center touch-pan-y select-none"
              title="แตะปัดซ้าย-ขวาบนมือถือเพื่อเปลี่ยนรูป"
            >
              {/* Left Arrow Button (Previous Photo) - Vertically Centered on Image */}
              {totalMediaCount > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePrevPhoto();
                  }}
                  className="absolute left-1.5 sm:left-3 top-1/2 -translate-y-1/2 z-40 flex items-center justify-center h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-[#14062e]/90 hover:bg-gradient-to-r hover:from-pink-500 hover:to-purple-600 active:scale-90 text-white border-2 border-purple-400/60 backdrop-blur-md shadow-2xl transition-all cursor-pointer group"
                  title="ดูภาพก่อนหน้า (กดปุ่มลูกศรซ้าย ← หรือปัดขวา)"
                  aria-label="ดูภาพก่อนหน้า"
                >
                  <ChevronLeft className="h-7 w-7 sm:h-8 sm:w-8 text-white transition-colors" />
                </button>
              )}

              {/* Right Arrow Button (Next Photo) - Vertically Centered on Image */}
              {totalMediaCount > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNextPhoto();
                  }}
                  className="absolute right-1.5 sm:right-3 top-1/2 -translate-y-1/2 z-40 flex items-center justify-center h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-[#14062e]/90 hover:bg-gradient-to-r hover:from-pink-500 hover:to-purple-600 active:scale-90 text-white border-2 border-purple-400/60 backdrop-blur-md shadow-2xl transition-all cursor-pointer group"
                  title="ดูภาพถัดไป (กดปุ่มลูกศรขวา → หรือปัดซ้าย)"
                  aria-label="ดูภาพถัดไป"
                >
                  <ChevronRight className="h-7 w-7 sm:h-8 sm:w-8 text-white transition-colors" />
                </button>
              )}

              {/* Left Tap Zone (Previous Photo) */}
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevPhoto();
                }}
                className="absolute left-0 top-0 bottom-0 w-1/4 z-30 cursor-pointer"
                title="แตะด้านซ้ายเพื่อดูภาพก่อนหน้า"
                aria-label="แตะเพื่อดูภาพก่อนหน้า"
              />

              {/* Right Tap Zone (Next Photo) */}
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextPhoto();
                }}
                className="absolute right-0 top-0 bottom-0 w-1/4 z-30 cursor-pointer"
                title="แตะด้านขวาเพื่อดูภาพถัดไป"
                aria-label="แตะเพื่อดูภาพถัดไป"
              />

              <img
                key={`${activeLightboxMedia.id}-${isFullOriginalView}`}
                src={
                  isFullOriginalView
                    ? `${getClientBasePath()}/api/v1/image-proxy/${activeLightboxMedia.id}?type=original`
                    : formatMediaUrl(activeLightboxMedia.reportReadyJpgUrl, activeLightboxMedia.id, "report")
                }
                alt={activeLightboxMedia.fileName}
                draggable={false}
                className="max-h-[50vh] sm:max-h-[70vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-purple-800/40 select-none transition-all duration-200"
                onError={(e) => {
                  const target = e.currentTarget;
                  const proxyUrl = `${getClientBasePath()}/api/v1/image-proxy/${activeLightboxMedia.id}?type=report`;
                  if (!target.src.includes(`/api/v1/image-proxy/${activeLightboxMedia.id}`)) {
                    target.src = proxyUrl;
                  }
                }}
              />
            </div>

            {/* Bottom Floating Control Panel */}
            <div className="mt-3 w-full rounded-2xl sm:rounded-3xl bg-[#140832]/95 p-3.5 sm:p-5 border border-purple-800/50 text-xs text-purple-200 space-y-3 backdrop-blur-xl shadow-2xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold text-white text-sm line-clamp-2">
                    {activeLightboxMedia.aiCaption || activeLightboxMedia.fileName}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2 text-purple-400/80 text-[11px] mt-1">
                    <span className="font-semibold text-purple-200">{activeLightboxMedia.cameraModel || "กล้องดิจิทัล"}</span>
                    <span>•</span>
                    {activeLightboxMedia.width && activeLightboxMedia.height && (
                      <>
                        <span className="text-cyan-300 font-bold">
                          สัดส่วน {getAspectRatioLabel(activeLightboxMedia.width, activeLightboxMedia.height)}
                        </span>
                        <span>•</span>
                        <span className="text-white font-mono">
                          {activeLightboxMedia.width} x {activeLightboxMedia.height} px
                        </span>
                        <span>•</span>
                      </>
                    )}
                    <span>{formatMb(Number(activeLightboxMedia.fileSizeBytes))}</span>
                    <span>•</span>
                    <span className="font-mono text-purple-300 truncate max-w-[200px]" title={activeLightboxMedia.fileName}>
                      {activeLightboxMedia.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsFullOriginalView(!isFullOriginalView)}
                      className={`ml-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                        isFullOriginalView
                          ? "bg-amber-500/30 text-amber-300 border-amber-500/60 shadow-sm shadow-amber-500/20"
                          : "bg-purple-900/50 text-purple-300 border-purple-700/50 hover:bg-purple-800/60 hover:text-white"
                      }`}
                      title="คลิกเพื่อสลับดูภาพไฟล์ต้นฉบับแท้ 100% ไม่บีบอัด"
                    >
                      {isFullOriginalView ? "💎 กำลังแสดง: ไฟล์ต้นฉบับแท้" : "🔍 สลับดูไฟล์ต้นฉบับ 100%"}
                    </button>
                  </div>
                </div>

                {/* Compact Action Toolbar (Clear Icons + Concise Labels) */}
                <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto pt-1 sm:pt-0">
                  {/* 1. Download Original */}
                  <button
                    type="button"
                    onClick={() => handleDownloadSinglePhoto(activeLightboxMedia, "original")}
                    disabled={downloadingMediaId === activeLightboxMedia.id}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 px-2.5 py-1.5 text-xs font-bold text-white shadow-md shadow-pink-500/20 hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
                    title="ดาวน์โหลดภาพต้นฉบับคมชัดสูงสุด 100%"
                  >
                    {downloadingMediaId === activeLightboxMedia.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    ) : (
                      <Download className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="truncate">ต้นฉบับ</span>
                  </button>

                  {/* 2. Download Report HD */}
                  <button
                    type="button"
                    onClick={() => handleDownloadSinglePhoto(activeLightboxMedia, "report")}
                    disabled={downloadingMediaId === activeLightboxMedia.id}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-purple-600/70 bg-purple-900/60 px-2.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-800 hover:text-white active:scale-95 transition-all disabled:opacity-50"
                    title="ดาวน์โหลดภาพขนาด HD สำหรับทำรายงาน 5 บท"
                  >
                    <FileText className="h-3.5 w-3.5 text-purple-300 shrink-0" />
                    <span className="truncate">รายงาน 5 บท</span>
                  </button>

                  {/* 3. Download PR Watermark */}
                  <button
                    type="button"
                    onClick={() => handleDownloadSinglePhoto(activeLightboxMedia, "watermark")}
                    disabled={downloadingMediaId === activeLightboxMedia.id}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-purple-700/60 bg-[#1F0F4C] px-2.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-[#2B1464] hover:text-white active:scale-95 transition-all disabled:opacity-50"
                    title="ดาวน์โหลดภาพพร้อมติดโลโก้ PR วิทยาลัย"
                  >
                    <Tag className="h-3.5 w-3.5 text-pink-400 shrink-0" />
                    <span className="truncate">ติดโลโก้ PR</span>
                  </button>

                  {/* 4. Move Photo */}
                  <button
                    type="button"
                    onClick={() => openMoveModalForSingle(activeLightboxMedia)}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-950/40 px-2.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900/50 hover:text-white active:scale-95 transition-all"
                    title="ย้ายรูปภาพนี้ไปยังอัลบั้มอื่น"
                  >
                    <FolderInput className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    <span className="truncate">ย้าย</span>
                  </button>
                </div>
              </div>

              {/* Mobile Dedicated Prev/Next Navigation Bar & Shortcut Guide */}
              <div className="flex flex-col gap-2 rounded-2xl bg-gradient-to-r from-[#200B42] via-[#2A0E52] to-[#200B42] border border-purple-600/40 p-2 text-xs">
                {/* Touch-Friendly Thumb Prev / Counter / Next Controller */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePrevPhoto();
                    }}
                    disabled={totalMediaCount <= 1}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-purple-900/80 hover:bg-pink-600/40 text-purple-100 hover:text-white border border-purple-500/50 active:scale-95 transition-all disabled:opacity-40 font-bold shadow-sm cursor-pointer select-none"
                    aria-label="ดูภาพก่อนหน้า"
                  >
                    <ChevronLeft className="h-4 w-4 text-pink-400 shrink-0" />
                    <span className="text-xs">ภาพก่อนหน้า</span>
                  </button>

                  <div className="px-3.5 py-1.5 rounded-lg bg-black/50 text-center font-mono font-bold text-pink-300 text-xs shrink-0 border border-purple-700/60 shadow-inner">
                    {currentMediaIndex + 1} / {totalMediaCount}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNextPhoto();
                    }}
                    disabled={totalMediaCount <= 1}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-600 hover:to-purple-700 text-white font-bold shadow-lg shadow-pink-500/25 active:scale-95 transition-all disabled:opacity-40 cursor-pointer select-none"
                    aria-label="ดูภาพถัดไป"
                  >
                    <span className="text-xs">ภาพถัดไป</span>
                    <ChevronRight className="h-4 w-4 text-white shrink-0" />
                  </button>
                </div>

                <div className="flex items-center justify-between px-1 text-[11px] text-purple-300/80">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="text-pink-400 font-bold shrink-0">📱 ทริกมือถือ:</span>
                    <span className="truncate">ปัดซ้าย-ขวาบนภาพ หรือแตะปุ่มลูกศรเพื่อเลื่อนดูรูป</span>
                  </div>
                  <div className="text-[10px] text-purple-400 font-mono hidden sm:block shrink-0">
                    คีย์บอร์ด: ← ย้อนกลับ | → ถัดไป | Esc ปิด
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QR CODE MODAL FOR 5-CHAPTER REPORT APPENDICES */}
      {isQrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in">
          <div className="relative w-full max-w-md rounded-3xl border border-purple-800/60 bg-[#13072E]/95 p-6 shadow-2xl text-center space-y-4 backdrop-blur-xl">
            <button
              onClick={() => setIsQrModalOpen(false)}
              className="absolute top-4 right-4 text-purple-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-pink-500/20 to-purple-600/30 text-pink-400 border border-pink-500/30 mb-2 shadow-lg shadow-pink-500/20">
                <QrCode className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-white">
                QR Code สำหรับภาคผนวกรายงาน 5 บท
              </h3>
              <p className="text-xs text-purple-300/80">
                คัดลอกหรือพิมพ์ QR Code นี้ไปวางในรายงานสรุปโครงการ 5 บท หรือ วPA
              </p>
            </div>

            {/* QR Card Template for Printing */}
            <div className="rounded-2xl border border-purple-800/40 bg-white p-6 shadow-inner text-slate-900 space-y-3">
              <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                วิทยาลัยสารพัดช่างน่าน • NPC_PhotoSync
              </div>
              <img
                src={qrImageUrl}
                alt="Album QR Code"
                className="mx-auto h-48 w-48 rounded-lg shadow-md border"
              />
              <div className="font-mono text-xs font-bold text-purple-900">
                {album.albumCode}
              </div>
              <div className="text-[10px] text-slate-500 line-clamp-1">
                {album.title}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-full border border-purple-700/60 bg-[#1E0F4B] px-4 py-2 text-xs font-semibold text-purple-200 hover:bg-[#281464] hover:text-white transition-all"
              >
                <Printer className="h-4 w-4" />
                <span>พิมพ์ QR Code</span>
              </button>
              <button
                onClick={copyShareLink}
                className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-pink-500/30 hover:brightness-110 transition-all"
              >
                <Copy className="h-4 w-4" />
                <span>คัดลอกลิงก์</span>
              </button>
              {getValidDriveFolderUrl(album.driveFolderUrl) && (
                <button
                  onClick={copyDriveLink}
                  className="flex items-center gap-1.5 rounded-full border border-blue-500/40 bg-blue-500/20 px-4 py-2 text-xs font-bold text-blue-200 hover:bg-blue-500/30 transition-all"
                >
                  <HardDrive className="h-4 w-4" />
                  <span>{driveCopySuccess ? "คัดลอกลิงก์ Drive แล้ว!" : "คัดลอกลิงก์ Drive"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LINE SHARE FLEX CARD MODAL */}
      {isLineModalOpen && album && (
        <LineShareModal
          isOpen={isLineModalOpen}
          onClose={() => setIsLineModalOpen(false)}
          album={{
            ...album,
            mediaFiles: album.mediaFiles.map((m) => ({
              id: m.id,
              thumbnailUrl: formatMediaUrl(m.thumbnailWebpUrl, m.id, "thumb"),
              mediumUrl: formatMediaUrl(m.reportReadyJpgUrl, m.id, "report"),
              originalUrl: formatMediaUrl(m.reportReadyJpgUrl, m.id, "report"),
              isFeatured: m.isFeatured,
            })),
          }}
        />
      )}

      {/* COLLABORATIVE ADD PHOTOS MODAL */}
      {isAddPhotosModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in">
          <div className="relative w-full max-w-lg rounded-3xl border border-purple-800/60 bg-[#13072E]/95 p-6 shadow-2xl text-left space-y-4 backdrop-blur-xl max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => {
                if (!isUploadingMore) {
                  setIsAddPhotosModalOpen(false);
                  addPhotosPreviewUrls.forEach((u) => URL.revokeObjectURL(u));
                  setAddPhotosPreviewUrls([]);
                  setAddPhotosFiles([]);
                }
              }}
              disabled={isUploadingMore}
              className="absolute top-4 right-4 text-purple-400 hover:text-white disabled:opacity-30"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-pink-500/20 to-purple-600/30 text-pink-400 border border-pink-500/30 mb-1 shadow-lg shadow-pink-500/20">
                <Camera className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>เพิ่มรูปภาพเข้าสู่อัลบั้มนี้</span>
              </h3>
              <p className="text-xs text-purple-300/80 line-clamp-1">
                กิจกรรม: <span className="font-semibold text-white">{album.title}</span> ({album.albumCode})
              </p>
            </div>

            {/* Upload Selector Box */}
            <label
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-purple-700/60 bg-[#190C3E]/50 p-6 text-center cursor-pointer hover:border-pink-500/70 hover:bg-[#200F4E]/60 transition-all ${
                isUploadingMore ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-pink-500/20 to-purple-600/30 text-pink-300 border border-pink-500/30 mb-2">
                <Upload className="h-6 w-6" />
              </div>
              <span className="text-xs font-bold text-white">
                แตะเพื่อถ่ายรูป หรือ เลือกรูปจากมือถือ/คอมพิวเตอร์
              </span>
              <span className="text-[11px] text-purple-300/70 mt-1">
                เลือกได้หลายรูปพร้อมกัน (รองรับ JPG, PNG, WebP)
              </span>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={handleSelectMoreFiles}
                disabled={isUploadingMore}
                className="hidden"
              />
            </label>

            {/* Selected Thumbnails Preview Grid */}
            {addPhotosPreviewUrls.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-purple-200">
                    รูปภาพที่เลือกไว้ ({addPhotosFiles.length} รูป):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      addPhotosPreviewUrls.forEach((u) => URL.revokeObjectURL(u));
                      setAddPhotosPreviewUrls([]);
                      setAddPhotosFiles([]);
                    }}
                    disabled={isUploadingMore}
                    className="text-[11px] text-pink-400 hover:underline"
                  >
                    ล้างทั้งหมด
                  </button>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-44 overflow-y-auto p-1 rounded-xl bg-[#0B051B] border border-purple-900/40">
                  {addPhotosPreviewUrls.map((url, idx) => (
                    <div key={idx} className="relative aspect-square rounded-lg overflow-hidden border border-purple-800/40">
                      <img src={url} alt={`preview_${idx}`} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                    </div>
                  ))}
                  {addPhotosFiles.length > addPhotosPreviewUrls.length && (
                    <div className="aspect-square rounded-lg bg-purple-900/40 border border-pink-500/40 flex flex-col items-center justify-center p-1 text-center">
                      <span className="text-xs font-black text-pink-300">
                        +{addPhotosFiles.length - addPhotosPreviewUrls.length}
                      </span>
                      <span className="text-[9px] text-purple-200 leading-tight">
                        รูปพร้อมส่ง
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Upload Progress Bar */}
            {isUploadingMore && (
              <div className="space-y-2 rounded-2xl border border-pink-500/30 bg-pink-950/20 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-pink-300 font-semibold truncate pr-2">
                    <Loader2 className="h-4 w-4 animate-spin text-pink-400 shrink-0" />
                    <span className="truncate">{uploadProgressText}</span>
                  </span>
                  <span className="font-mono font-bold text-pink-400 shrink-0">
                    {uploadProgressPercent}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#180C3E]">
                  <div
                    className="h-full bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 transition-all duration-300"
                    style={{ width: `${uploadProgressPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Cloud Storage & Processing Notice */}
            <div className="rounded-xl bg-purple-950/40 border border-purple-800/40 p-3 text-[11px] text-purple-300/80 space-y-1">
              <div className="flex items-center gap-1.5 text-cyan-300 font-semibold">
                <HardDrive className="h-3.5 w-3.5" />
                <span>ซิงค์ตรงเข้า Google Drive อัตโนมัติ</span>
              </div>
              <p>
                ภาพต้นฉบับจะถูกนำไปรวมในโฟลเดอร์ Google Drive ของกิจกรรมนี้ทันที พร้อมประมวลผลย่อขนาดระดับ HD เพื่อใช้ประกอบรายงาน 5 บท
              </p>
            </div>

            {/* Submit & Cancel Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-purple-900/40">
              <button
                type="button"
                onClick={() => {
                  if (!isUploadingMore) {
                    setIsAddPhotosModalOpen(false);
                    addPhotosPreviewUrls.forEach((u) => URL.revokeObjectURL(u));
                    setAddPhotosPreviewUrls([]);
                    setAddPhotosFiles([]);
                  }
                }}
                disabled={isUploadingMore}
                className="rounded-2xl border border-purple-800/50 bg-[#190C3E] px-4 py-2 text-xs font-semibold text-purple-300 hover:text-white disabled:opacity-50"
              >
                ยกเลิก
              </button>

              <button
                type="button"
                onClick={handleSubmitAddPhotos}
                disabled={isUploadingMore || addPhotosFiles.length === 0}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 to-purple-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-pink-500/25 hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
              >
                {isUploadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{uploadProgressText || "กำลังอัปโหลด..."}</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>บันทึก {addPhotosFiles.length > 0 ? `${addPhotosFiles.length} รูปภาพ` : ""}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Retroactive Link Modal */}
      <LinkProjectModal
        isOpen={isLinkModalOpen}
        onClose={() => setIsLinkModalOpen(false)}
        album={album}
        onLinkSuccess={() => loadAlbum()}
      />

      {/* Move Photo Modal */}
      {isMoveModalOpen && photosToMove.length > 0 && album && (
        <MovePhotoModal
          isOpen={isMoveModalOpen}
          onClose={() => {
            setIsMoveModalOpen(false);
            setPhotosToMove([]);
          }}
          sourceAlbum={{
            id: album.id,
            albumCode: album.albumCode,
            title: album.title,
          }}
          photosToMove={photosToMove}
          onMoveSuccess={() => {
            setActiveLightboxMedia(null);
            setSelectedMediaIds([]);
            loadAlbum();
          }}
        />
      )}
    </div>
  );
}
