"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Upload,
  Zap,
  Calendar,
  Layers,
  FolderSync,
  CheckCircle2,
  AlertCircle,
  Loader2,
  HardDrive,
  Trash2,
  Bot,
  MessageSquare,
  FileImage,
  Sparkles,
  Search,
  RefreshCw,
  User,
  ChevronDown,
  ChevronUp,
  Check,
  Newspaper,
  Wand2,
  FileText,
} from "lucide-react";
import { AlbumType } from "@prisma/client";
import {
  getAcademicTermInfo,
  formatAlbumCode,
  NPC_DIVISIONS,
  NPC_DEPARTMENTS,
  ALBUM_TYPE_PREFIX_MAP,
  normalizeNpcDivision,
  NPC_DIVISION_DEFAULT_DEPARTMENTS,
} from "@/lib/academic-utils";
import { showAlert, npcSwal } from "@/lib/sweetalert";
import { apiUrl, getClientBasePath } from "@/lib/basepath";
import { getValidDriveFolderUrl } from "@/lib/drive-utils";
import {
  serializeNewsDescription,
  generateDraftNewsArticle,
} from "@/lib/news-utils";

interface SmartFlowProjectItem {
  id: string;
  projectCode: string;
  projectName: string;
  academicYear?: number;
  budgetYear?: number;
  divisionName: string;
  departmentName?: string | null;
  ownerTeacherName: string;
}

interface QuickUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (newAlbum: any) => void;
}

export function QuickUploadModal({
  isOpen,
  onClose,
  onSuccess,
}: QuickUploadModalProps) {
  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [albumType, setAlbumType] = useState<AlbumType>(AlbumType.ROUTINE);
  const [projectId, setProjectId] = useState<string>("");
  const [divisionName, setDivisionName] = useState<string>("ฝ่ายบริหารทรัพยากร");
  const [departmentName, setDepartmentName] = useState<string>("งานศูนย์ดิจิทัลและสื่อสารองค์กร");

  // 5W1H Journalism & PR News State
  const [newsWho, setNewsWho] = useState("");
  const [newsWhat, setNewsWhat] = useState("");
  const [newsWhere, setNewsWhere] = useState("ณ วิทยาลัยสารพัดช่างน่าน");
  const [newsWhen, setNewsWhen] = useState("");
  const [newsWhy, setNewsWhy] = useState("");
  const [newsHow, setNewsHow] = useState("");
  const [isNewsExpanded, setIsNewsExpanded] = useState(false);

  // Options Toggles
  const [autoOptimize, setAutoOptimize] = useState(true);
  const [runAiTagging, setRunAiTagging] = useState(true);
  const [sendLineNotify, setSendLineNotify] = useState(true);

  // Files & Upload State
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [projects, setProjects] = useState<SmartFlowProjectItem[]>([]);
  const [isProjectsLoading, setIsProjectsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [configuredCurrentTerm, setConfiguredCurrentTerm] = useState<any | null>(null);
  const [departmentsList, setDepartmentsList] = useState<string[]>(Array.from(NPC_DEPARTMENTS));
  const [projectSearchTerm, setProjectSearchTerm] = useState("");
  const [isSyncingProjects, setIsSyncingProjects] = useState(false);
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const projectDropdownRef = useRef<HTMLDivElement>(null);

  // Close project combobox when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        projectDropdownRef.current &&
        !projectDropdownRef.current.contains(e.target as Node)
      ) {
        setIsProjectDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Calculate Academic Info Dynamically
  const termInfo = getAcademicTermInfo(new Date(eventDate || new Date()));

  // Estimate preview album code & Google Drive path
  const estimatedCode = formatAlbumCode(
    albumType,
    new Date(eventDate || new Date()),
    1
  );

  const driveCategory =
    albumType === AlbumType.PROJECT
      ? "01_โครงการตามแผน"
      : albumType === AlbumType.ROUTINE
      ? "02_งานประจำและทั่วไป"
      : albumType === AlbumType.ADHOC
      ? "03_กิจกรรมเฉพาะกิจ"
      : "04_คลังภาพประชาสัมพันธ์";

  // Selected project reference for dynamic path preview
  const selectedProj = projects.find(
    (p) => p.id === projectId || p.projectCode === projectId
  );

  const driveYear =
    albumType === AlbumType.PROJECT && selectedProj?.academicYear
      ? selectedProj.academicYear
      : termInfo.academicYear;

  const displayAlbumCode =
    albumType === AlbumType.PROJECT && selectedProj?.projectCode
      ? selectedProj.projectCode
      : estimatedCode;

  const drivePathPreview = `/${driveYear}/${driveCategory}/${displayAlbumCode}`;

  // Load SmartFlow Projects & Dynamic Departments when modal opens
  useEffect(() => {
    if (isOpen) {
      loadProjects();
      loadDepartments();
    } else {
      resetForm();
    }
  }, [isOpen]);

  const loadDepartments = async () => {
    try {
      const res = await fetch(apiUrl("/api/departments"));
      const data = await res.json();
      if (data.success && Array.isArray(data.departments) && data.departments.length > 0) {
        const names = data.departments.map((d: any) => d.name);
        setDepartmentsList(names);
      }
    } catch (err) {
      console.warn("Could not load departments:", err);
    }
  };

  const loadProjects = async (forceSync = false) => {
    setIsProjectsLoading(true);
    if (forceSync) setIsSyncingProjects(true);
    try {
      // Query projects from /api/projects (with optional forceSync to refresh from npc_smartflow)
      const url = apiUrl(`/api/projects${forceSync ? "?sync=1" : ""}`);
      const res = await fetch(url);
      const data = await res.json();
      if (data.success && Array.isArray(data.projects) && data.projects.length > 0) {
        setProjects(data.projects);
      } else {
        // Fallback seed projects only if DB has 0 projects
        setProjects((prev) => (prev.length > 0 ? prev : [
          {
            id: "p1",
            projectCode: "PRJ-69-001",
            projectName: "โครงการอบรมเชิงปฏิบัติการพัฒนาทักษะปัญญาประดิษฐ์ (AI) เพื่อวิชาชีพสู่อนาคต",
            divisionName: "ฝ่ายวิชาการ",
            departmentName: "แผนกวิชาเทคโนโลยีสารสนเทศ",
            ownerTeacherName: "นายสมชาย วิชาการ",
          },
          {
            id: "p2",
            projectCode: "PRJ-69-002",
            projectName: "โครงการสืบสานประเพณีแข่งเรือเมืองน่านและพัฒนาจิตอาสาชุมชน",
            divisionName: "ฝ่ายกิจการนักเรียนนักศึกษา",
            departmentName: "งานกิจกรรมนักเรียนนักศึกษา",
            ownerTeacherName: "นางสาวกัญญา พัฒนกิจ",
          },
          {
            id: "p3",
            projectCode: "PRJ-69-003",
            projectName: "โครงการศูนย์ซ่อมสร้างเพื่อชุมชน (Fix It Center) ประจำปีงบประมาณ 2569",
            divisionName: "ฝ่ายยุทธศาสตร์และแผนงาน",
            departmentName: "งานโครงการพิเศษและบริการวิชาชีพ",
            ownerTeacherName: "นายเกรียงไกร ช่างยนต์",
          },
        ]));
      }

      // Load active system academic term
      const termsRes = await fetch(apiUrl("/api/admin/academic-terms"));
      const termsData = await termsRes.json();
      if (termsData.success && termsData.currentTerm) {
        setConfiguredCurrentTerm(termsData.currentTerm);
      }
    } catch (err) {
      console.warn("Could not load projects:", err);
    } finally {
      setIsProjectsLoading(false);
      setIsSyncingProjects(false);
    }
  };

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setEventDate(new Date().toISOString().split("T")[0]);
    setAlbumType(AlbumType.ROUTINE);
    setProjectId("");
    setProjectSearchTerm("");
    setIsProjectDropdownOpen(false);
    setDivisionName("ฝ่ายบริหารทรัพยากร");
    setDepartmentName("งานศูนย์ดิจิทัลและสื่อสารองค์กร");
    setNewsWho("");
    setNewsWhat("");
    setNewsWhere("ณ วิทยาลัยสารพัดช่างน่าน");
    setNewsWhen("");
    setNewsWhy("");
    setNewsHow("");
    setIsNewsExpanded(false);
    setSelectedFiles([]);
    previewUrls.forEach((u) => URL.revokeObjectURL(u));
    setPreviewUrls([]);
    setIsUploading(false);
    setUploadProgress(0);
    setUploadStatusText("");
    setErrorMessage("");
  };

  // Auto Draft Formal News Article using 5W1H fields
  const handleAutoDraftNews = () => {
    const formattedDate = eventDate
      ? new Date(eventDate).toLocaleDateString("th-TH", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "";

    const draft = generateDraftNewsArticle(
      {
        who: newsWho || "คณะผู้บริหาร คณะครู บุคลากรทางการศึกษา และนักเรียนนักศึกษา วิทยาลัยสารพัดช่างน่าน",
        what: newsWhat || (title ? `เข้าร่วมดำเนินกิจกรรม "${title}"` : ""),
        where: newsWhere || "ณ วิทยาลัยสารพัดช่างน่าน",
        when: newsWhen || (formattedDate ? `วันที่ ${formattedDate}` : ""),
        why: newsWhy || "เพื่อส่งเสริมทักษะวิชาชีพและพัฒนาคุณภาพการจัดการศึกษา",
        how: newsHow || "การดำเนินกิจกรรมเป็นไปด้วยความเรียบร้อยและบรรลุตามวัตถุประสงค์ทุกประการ",
      },
      title || "กิจกรรมวิทยาลัยสารพัดช่างน่าน",
      eventDate,
      divisionName,
      departmentName
    );

    setDescription(draft);
    showAlert.toast("ร่างเนื้อหาข่าวประชาสัมพันธ์เรียบร้อยแล้ว", "success");
  };

  // Handle Project Selection & Auto-fill Division/Department, Title, 5W1H & Description
  const handleProjectSelect = (pId: string) => {
    setProjectId(pId);
    const selected = projects.find((p) => p.id === pId || p.projectCode === pId);
    if (selected) {
      // 1. Normalize and set Division
      const normalizedDiv = normalizeNpcDivision(selected.divisionName);
      setDivisionName(normalizedDiv);

      // 2. Set Department / Section
      let matchedDept = "";
      if (selected.departmentName && selected.departmentName.trim()) {
        matchedDept = selected.departmentName.trim();
        setDepartmentName(matchedDept);
        setDepartmentsList((prev) => (prev.includes(matchedDept) ? prev : [matchedDept, ...prev]));
      } else {
        matchedDept =
          NPC_DIVISION_DEFAULT_DEPARTMENTS[normalizedDiv] || "งานกิจกรรมนักเรียนนักศึกษา";
        setDepartmentName(matchedDept);
        setDepartmentsList((prev) =>
          prev.includes(matchedDept) ? prev : [matchedDept, ...prev]
        );
      }

      // 3. Auto-fill title with project name
      setTitle(selected.projectName);

      // 4. Auto-fill 5W1H Journalism Details
      const whoValue = `คณะผู้บริหาร คณะครู และนักเรียนนักศึกษา วิทยาลัยสารพัดช่างน่าน${
        selected.ownerTeacherName ? ` (ผู้รับผิดชอบโครงการ: ${selected.ownerTeacherName})` : ""
      }`;
      const whatValue = `ดำเนินงานตาม ${selected.projectName} (${selected.projectCode})`;
      const whyValue = `เพื่อขับเคลื่อนการดำเนินงานตามแผนปฏิบัติราชการ สังกัด${normalizedDiv}`;
      const howValue = "การดำเนินงานโครงการเป็นไปด้วยความเรียบร้อย บรรลุตามวัตถุประสงค์และตัวชี้วัดที่กำหนด";

      setNewsWho(whoValue);
      setNewsWhat(whatValue);
      setNewsWhy(whyValue);
      setNewsHow(howValue);

      // 5. Auto-generate draft news in description
      const draft = generateDraftNewsArticle(
        {
          who: whoValue,
          what: whatValue,
          where: newsWhere || "ณ วิทยาลัยสารพัดช่างน่าน",
          when: newsWhen || `วันที่ ${new Date(eventDate).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })}`,
          why: whyValue,
          how: howValue,
        },
        selected.projectName,
        eventDate,
        normalizedDiv,
        matchedDept
      );
      setDescription(draft);
    }
  };

  // Handle manual Division Change & adjust default Department
  const handleDivisionChange = (newDiv: string) => {
    const normalized = normalizeNpcDivision(newDiv);
    setDivisionName(normalized);
    const defaultDept = NPC_DIVISION_DEFAULT_DEPARTMENTS[normalized];
    if (defaultDept) {
      setDepartmentName(defaultDept);
      setDepartmentsList((prev) => (prev.includes(defaultDept) ? prev : [defaultDept, ...prev]));
    }
  };

  // Handle File Selection (Cap browser previews to 24 images so 300+ files never freeze the browser)
  const MAX_PREVIEW_THUMBS = 24;

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    const validFiles = Array.from(files).filter((file) =>
      file.type.startsWith("image/")
    );
    if (validFiles.length === 0) return;

    setSelectedFiles((prev) => {
      const updated = [...prev, ...validFiles];
      setPreviewUrls((prevUrls) => {
        const remainingSlots = Math.max(0, MAX_PREVIEW_THUMBS - prevUrls.length);
        if (remainingSlots === 0) return prevUrls;
        const extraUrls = validFiles
          .slice(0, remainingSlots)
          .map((f) => URL.createObjectURL(f));
        return [...prevUrls, ...extraUrls];
      });
      return updated;
    });
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => {
      const nextFiles = prev.filter((_, i) => i !== index);
      setPreviewUrls((prevUrls) => {
        prevUrls.forEach((u) => URL.revokeObjectURL(u));
        return nextFiles
          .slice(0, MAX_PREVIEW_THUMBS)
          .map((f) => URL.createObjectURL(f));
      });
      return nextFiles;
    });
  };

  // Total Size Calculation
  const totalSizeBytes = selectedFiles.reduce((sum, f) => sum + f.size, 0);
  const totalSizeMb = (totalSizeBytes / (1024 * 1024)).toFixed(1);

  // Submit and Upload Handler
  const handleUploadSubmit = async () => {
    if (!title.trim()) {
      showAlert.warning("กรุณาระบุชื่อกิจกรรม", "กรุณากรอกชื่อกิจกรรม / อัลบั้มก่อนเริ่มอัปโหลด");
      titleInputRef.current?.focus();
      titleInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (selectedFiles.length === 0) {
      showAlert.warning("ยังไม่ได้เลือกรูปภาพ", "กรุณาเลือกไฟล์รูปภาพอย่างน้อย 1 รูป");
      return;
    }
    if (albumType === AlbumType.PROJECT && !projectId) {
      showAlert.warning("กรุณาเลือกโครงการ", "กรุณาเลือกรหัสโครงการจาก npc_smartflow สำหรับประเภทโครงการตามแผน");
      return;
    }

    setIsUploading(true);
    setErrorMessage("");
    setUploadProgress(15);
    setUploadStatusText("กำลังสร้างอัลบั้มและเตรียมพื้นที่ Google Shared Drive...");

    try {
      // 1. Serialize 5W1H News & readable description
      const formattedDate = eventDate
        ? new Date(eventDate).toLocaleDateString("th-TH", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "";

      const autoProse = (description && description.trim())
        ? description.trim()
        : (newsWho || newsWhat || newsWhy)
        ? generateDraftNewsArticle(
            {
              who: newsWho,
              what: newsWhat,
              where: newsWhere,
              when: newsWhen || (formattedDate ? `วันที่ ${formattedDate}` : ""),
              why: newsWhy,
              how: newsHow,
            },
            title,
            eventDate,
            divisionName,
            departmentName
          )
        : "";

      const finalDescription = serializeNewsDescription(
        {
          who: newsWho,
          what: newsWhat,
          where: newsWhere,
          when: newsWhen || (formattedDate ? `วันที่ ${formattedDate}` : ""),
          why: newsWhy,
          how: newsHow,
        },
        autoProse
      );

      // 2. Create Album with safe JSON parsing and auto-retry
      let createData: any = null;
      let lastCreateErr: Error | null = null;

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          if (attempt > 1) {
            setUploadStatusText("กำลังพยายามสร้างอัลบั้มใหม่อีกครั้ง...");
          }
          const createRes = await fetch(apiUrl("/api/albums"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title,
              description: finalDescription,
              eventDate,
              albumType,
              projectId: albumType === AlbumType.PROJECT ? projectId : null,
              divisionName,
              departmentName,
            }),
          });

          const createContentType = createRes.headers.get("content-type") || "";
          if (createContentType.includes("application/json")) {
            createData = await createRes.json();
          } else {
            const rawErr = await createRes.text();
            console.error(`Create album non-JSON response (attempt ${attempt}):`, rawErr);
            throw new Error(
              createRes.status === 504
                ? "เซิร์ฟเวอร์ใช้เวลาตอบสนองนานเกินกำหนด (HTTP 504 Gateway Timeout) กำลังลองใหม่อีกครั้ง..."
                : `เซิร์ฟเวอร์ขัดข้องในการสร้างอัลบั้ม (HTTP ${createRes.status}) กรุณาลองใหม่อีกครั้ง`
            );
          }

          if (!createRes.ok || !createData?.success) {
            throw new Error(createData?.error || "ไม่สามารถสร้างอัลบั้มในระบบได้");
          }

          lastCreateErr = null;
          break; // Succeeded!
        } catch (cErr: any) {
          lastCreateErr = cErr;
          if (attempt < 2) {
            console.warn(`[QuickUpload] Create album attempt ${attempt} failed, retrying in 1s:`, cErr);
            await new Promise((r) => setTimeout(r, 1200));
          }
        }
      }

      if (lastCreateErr || !createData?.data) {
        throw lastCreateErr || new Error("ไม่สามารถสร้างอัลบั้มในระบบได้");
      }

      const createdAlbum = createData.data;
      const CHUNK_SIZE = 1; // 1 file per request: minimizes payload size, avoids proxy timeouts & memory spikes
      const totalFiles = selectedFiles.length;
      const totalBatches = Math.ceil(totalFiles / CHUNK_SIZE);
      let uploadedCount = 0;
      let lastLineNotification: { success: boolean; error?: string } | null = null;

      // 2. Upload Batch Files in 1-by-1 chunks with auto-retry
      for (let i = 0; i < totalFiles; i += CHUNK_SIZE) {
        const chunk = selectedFiles.slice(i, i + CHUNK_SIZE);
        const isLastChunk = i + CHUNK_SIZE >= totalFiles;
        const currentBatchNum = Math.floor(i / CHUNK_SIZE) + 1;

        const currentPercent = Math.min(
          96,
          Math.round(20 + ((i + chunk.length) / totalFiles) * 76)
        );
        setUploadProgress(currentPercent);
        setUploadStatusText(
          `กำลังอัปโหลดรูปที่ ${currentBatchNum}/${totalBatches} (${chunk[0].name})...`
        );

        const formData = new FormData();
        chunk.forEach((f) => formData.append("files", f));
        formData.append("runAiTagging", String(runAiTagging && i < 2));
        // Send LINE notification only on the final chunk when all photos are registered
        formData.append("sendLineNotify", String(isLastChunk && sendLineNotify));

        let lastError: Error | null = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            if (attempt > 1) {
              setUploadStatusText(
                `รูปที่ ${currentBatchNum}/${totalBatches}: กำลังลองใหม่อีกครั้ง (รอบที่ ${attempt})...`
              );
              await new Promise((r) => setTimeout(r, 1500));
            }

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 90000);

            const uploadRes = await fetch(apiUrl(`/api/albums/${createdAlbum.id}/upload`), {
              method: "POST",
              body: formData,
              signal: controller.signal,
            });
            clearTimeout(timeoutId);

            const contentType = uploadRes.headers.get("content-type") || "";
            let uploadData: any;
            if (contentType.includes("application/json")) {
              uploadData = await uploadRes.json();
            } else {
              const rawText = await uploadRes.text();
              console.error(`Non-JSON response in batch ${currentBatchNum} (HTTP ${uploadRes.status}):`, rawText);
              throw new Error(`เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (HTTP ${uploadRes.status})`);
            }

            if (!uploadRes.ok || !uploadData.success) {
              throw new Error(uploadData.error || `ไม่สามารถอัปโหลดรูปภาพชุดที่ ${currentBatchNum} ได้`);
            }

            if (uploadData.data?.lineNotification) {
              lastLineNotification = uploadData.data.lineNotification;
            }

            lastError = null;
            break;
          } catch (batchErr: any) {
            lastError = batchErr;
            if (attempt < 2) {
              setUploadStatusText(`ชุดที่ ${currentBatchNum} กำลังลองส่งใหม่อีกครั้ง (รอบที่ 2)...`);
              await new Promise((r) => setTimeout(r, 1200));
            }
          }
        }

        if (lastError) {
          throw lastError;
        }

        uploadedCount += chunk.length;
      }

      setUploadProgress(100);
      setUploadStatusText("อัปโหลดและซิงค์ข้อมูลสำเร็จครบถ้วน 100%!");

      const filesCount = selectedFiles.length;
      const albumResult = createdAlbum;

      // Reset state to prevent duplicate submission
      setSelectedFiles([]);
      previewUrls.forEach((u) => URL.revokeObjectURL(u));
      setPreviewUrls([]);
      setIsUploading(false);

      if (onSuccess) {
        onSuccess(albumResult);
      }
      onClose();

      const shareOrigin = typeof window !== "undefined" ? window.location.origin : "";
      const albumShareUrl = `${shareOrigin}${getClientBasePath()}/albums/${albumResult.albumCode}?openExternalBrowser=1`;
      const validDriveUrl = getValidDriveFolderUrl(albumResult.driveFolderUrl);
      const eventDateStr = albumResult.eventDate ? albumResult.eventDate.slice(0, 10) : "";
      const lineShareMsg = `📢 [คลังภาพกิจกรรม วช.น่าน]\n📌 ${albumResult.title}\n📅 วันที่: ${eventDateStr}\n📸 จำนวน: ${filesCount} ภาพ\n🌐 เปิดดูภาพและดาวน์โหลด:\n${albumShareUrl}${validDriveUrl ? `\n📂 โฟลเดอร์ Google Drive (ต้นฉบับ):\n${validDriveUrl}` : ""}\nhttps://service.npc.ac.th/`;
      const isMobileClient = typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      const textForWebShare = `📢 [คลังภาพกิจกรรม วช.น่าน]\n📌 ${albumResult.title}\n📅 วันที่: ${eventDateStr}\n📸 จำนวน: ${filesCount} ภาพ${validDriveUrl ? `\n📂 Google Drive (ต้นฉบับ):\n${validDriveUrl}` : ""}\n🌐 เปิดดูภาพและดาวน์โหลด:`;
      const lineDirectShareLink = isMobileClient
        ? `https://line.me/R/msg/text/?${encodeURIComponent(lineShareMsg)}`
        : `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(albumShareUrl)}&text=${encodeURIComponent(textForWebShare)}`;

      try {
        await navigator.clipboard.writeText(lineShareMsg);
      } catch {}

      let lineHtmlStatus = '<span style="color: #94a3b8;">ไม่ได้เปิดใช้งาน</span>';
      if (sendLineNotify) {
        if (lastLineNotification?.success) {
          lineHtmlStatus = '<span style="color: #34d399;">✅ ส่งข้อความ Flex Message เข้ากลุ่ม LINE เรียบร้อย</span>';
        } else if (lastLineNotification?.error?.includes("monthly limit") || lastLineNotification?.error?.includes("limit")) {
          lineHtmlStatus = `
            <span style="color: #f59e0b;">⚠️ โควตาข้อความฟรีของ LINE OA ประจำเดือนนี้เต็มแล้ว (200 ข้อความ/เดือน)</span>
            <div style="margin-top: 6px;">
              <a href="${lineDirectShareLink}" target="_blank" style="display: inline-flex; align-items: center; gap: 4px; padding: 5px 12px; background: #06c755; color: white; border-radius: 9999px; text-decoration: none; font-weight: bold; font-size: 11px;">
                📲 คลิกที่นี่เพื่อแชร์ลงกลุ่ม LINE ทันที (คัดลอกข้อความพร้อมส่งแล้ว)
              </a>
            </div>
          `;
        } else {
          lineHtmlStatus = `
            <span style="color: #f87171;">⚠️ ไม่สามารถส่งข้อความอัตโนมัติได้</span>
            <div style="margin-top: 6px;">
              <a href="${lineDirectShareLink}" target="_blank" style="display: inline-flex; align-items: center; gap: 4px; padding: 5px 12px; background: #06c755; color: white; border-radius: 9999px; text-decoration: none; font-weight: bold; font-size: 11px;">
                📲 คลิกเพื่อแชร์ลงกลุ่ม LINE ด้วยตนเอง (คัดลอกข้อความพร้อมส่งแล้ว)
              </a>
            </div>
          `;
        }
      }

      // Show comprehensive SweetAlert2 dialog with 1-click view link
      await npcSwal.fire({
        icon: "success",
        title: "🎉 อัปโหลดและสร้างอัลบั้มสำเร็จ!",
        html: `
          <div style="text-align: left; font-size: 13px; line-height: 1.6; margin-top: 12px; color: #f1f5f9; background: rgba(255,255,255,0.05); padding: 14px; border-radius: 16px; border: 1px solid rgba(236,72,153,0.25);">
            <div style="margin-bottom: 6px;"><strong style="color: #f472b6;">📌 ชื่อกิจกรรม:</strong> ${albumResult.title}</div>
            <div style="margin-bottom: 6px;"><strong style="color: #f472b6;">🏷️ รหัสอัลบั้ม:</strong> <span style="color: #fb7185; font-family: monospace; font-weight: bold;">${albumResult.albumCode}</span></div>
            <div style="margin-bottom: 6px;"><strong style="color: #f472b6;">🖼️ จำนวนรูปภาพ:</strong> <span style="color: #34d399; font-weight: bold;">${filesCount} รูป</span></div>
            <div style="margin-bottom: 6px;"><strong style="color: #f472b6;">☁️ Google Drive:</strong> สำรองไฟล์ต้นฉบับ 100% เรียบร้อย${validDriveUrl ? ` • <a href="${validDriveUrl}" target="_blank" rel="noopener noreferrer" style="color: #60a5fa; text-decoration: underline;">เปิดโฟลเดอร์ Drive</a>` : ""}</div>
            <div><strong style="color: #f472b6;">💬 แจ้งเตือน LINE:</strong> ${lineHtmlStatus}</div>
          </div>
        `,
        showCancelButton: true,
        confirmButtonText: "🌐 เปิดดูอัลบั้มทันที",
        cancelButtonText: "ตกลง (เสร็จสิ้น)",
        confirmButtonColor: "#ec4899",
        cancelButtonColor: "#4c1d95",
        backdrop: "rgba(9, 5, 20, 0.85)",
        allowOutsideClick: false,
      }).then((result) => {
        if (result.isConfirmed) {
          window.location.href = `${getClientBasePath()}/albums/${albumResult.albumCode}`;
        }
      });
    } catch (err: any) {
      console.error("Upload error:", err);
      setIsUploading(false);
      setErrorMessage(err.message || "เกิดข้อผิดพลาดในการอัปโหลด");
      showAlert.error(
        "อัปโหลดไม่สำเร็จ",
        err.message || "เกิดข้อผิดพลาดในการเชื่อมต่อหรืออัปโหลดรูปภาพ กรุณาลองใหม่อีกครั้ง"
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-0 sm:p-4 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto overflow-x-hidden">
      <div className="relative w-full max-w-full sm:max-w-4xl h-full sm:h-auto max-h-[100dvh] sm:max-h-[92vh] sm:my-auto rounded-none sm:rounded-3xl border-0 sm:border border-purple-800/60 bg-[#13072E] shadow-2xl overflow-hidden flex flex-col backdrop-blur-xl">
        {/* Full-Screen Blocking Uploading Overlay */}
        {isUploading && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0d041e]/95 backdrop-blur-md p-6 text-center animate-in fade-in duration-200">
            <div className="relative flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-3xl bg-gradient-to-tr from-pink-500 via-rose-500 to-amber-500 shadow-2xl shadow-pink-500/40 mb-4 animate-pulse">
              <Loader2 className="h-8 w-8 sm:h-10 sm:w-10 text-white animate-spin" />
            </div>

            <h3 className="text-base sm:text-xl font-bold text-white mb-1.5">
              กำลังอัปโหลดและประมวลผลรูปภาพ...
            </h3>
            <p className="text-xs sm:text-sm text-pink-300 font-medium mb-4 max-w-md">
              {uploadStatusText}
            </p>

            {/* Progress Bar Container */}
            <div className="w-full max-w-md space-y-2 mb-4">
              <div className="flex items-center justify-between text-xs text-purple-300">
                <span>ความคืบหน้าการซิงค์ข้อมูล</span>
                <span className="font-mono font-bold text-pink-400">{uploadProgress}%</span>
              </div>
              <div className="h-3 sm:h-3.5 w-full overflow-hidden rounded-full bg-[#180C3E] border border-purple-800/50 shadow-inner p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-amber-400 transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200/90 max-w-md">
              ⚠️ กำลังซิงค์ไฟล์ต้นฉบับขึ้น Google Shared Drive และจัดเตรียมข้อมูล<br />
              <strong className="text-amber-300">กรุณาอย่าปิดหน้าต่างนี้ หรือกดซ้ำ เพื่อป้องกันการอัปโหลดซ้ำซ้อน</strong>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between border-b border-purple-900/40 bg-[#180C3E]/95 px-4 sm:px-6 py-3 sm:py-4 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 pr-2">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-amber-500 text-white shadow-lg shadow-pink-500/30 shrink-0">
              <Zap className="h-4 w-4 sm:h-5 sm:w-5 fill-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-lg font-black text-white truncate">
                อัปโหลดภาพด่วน (Quick Upload)
              </h2>
              <p className="text-[10px] sm:text-xs text-purple-300/80 truncate">
                ระบบซิงค์ Google Shared Drive & npc_smartflow
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isUploading}
            className="rounded-full p-2 text-purple-400 hover:bg-[#25135A] hover:text-white transition-colors disabled:opacity-50 shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {errorMessage && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3.5 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* STEP 1: Basic Information */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-pink-300 uppercase tracking-wider flex items-center gap-1.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 text-white text-[10px] font-black shrink-0">
                  1
                </span>
                ข้อมูลกิจกรรม
              </span>

              {/* Dynamic Academic Term Badge */}
              <div className="flex flex-wrap items-center gap-1.5">
                {configuredCurrentTerm && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    ภาคเรียน {configuredCurrentTerm.semester}/{configuredCurrentTerm.academicYear}
                  </span>
                )}
                <div className="flex items-center gap-1.5 rounded-full bg-[#1B0E44] border border-purple-700/50 px-2.5 sm:px-3 py-1 text-[10px] sm:text-[11px] font-medium text-pink-300">
                  <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-pink-400 shrink-0" />
                  <span>
                    ภาคเรียนที่ {termInfo.semester}/{termInfo.academicYear} (ปีงบฯ {termInfo.budgetYear})
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-semibold text-purple-200">
                  ชื่อกิจกรรม / ชื่องาน <span className="text-pink-400">*</span>
                </label>
                <input
                  ref={titleInputRef}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="เช่น พิธีไหว้ครูช่าง, กิจกรรมเข้าแถวเคารพธงชาติ, อบรมหุ่นยนต์อัจฉริยะ..."
                  className="w-full rounded-2xl border border-purple-800/50 bg-[#1A0E42]/80 px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm text-purple-100 placeholder-purple-400/60 focus:border-pink-500 focus:outline-none focus:ring-1 focus:ring-pink-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-purple-200">
                  วันที่จัดกิจกรรม <span className="text-pink-400">*</span>
                </label>
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full rounded-2xl border border-purple-800/50 bg-[#1A0E42]/80 px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm text-purple-100 focus:border-pink-500 focus:outline-none"
                />
              </div>
            </div>

            {/* 5W1H PR News & One-Page Bulletin Section */}
            <div className="rounded-2xl border border-pink-500/30 bg-gradient-to-br from-[#1C0E46]/90 via-[#150836]/95 to-[#1A0A3D]/90 p-3.5 sm:p-4 space-y-3 shadow-lg">
              <div
                onClick={() => setIsNewsExpanded((prev) => !prev)}
                className="flex items-center justify-between cursor-pointer select-none group"
              >
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-tr from-pink-500 to-rose-500 text-white shadow-md shadow-pink-500/20">
                    <Newspaper className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-2">
                      <span>เขียนข่าวประชาสัมพันธ์ & ข่าวแผ่นเดียว (หลัก 5W1H)</span>
                      <span className="rounded-full bg-pink-500/20 border border-pink-500/40 px-2 py-0.5 text-[10px] font-bold text-pink-300">
                        ใคร • ทำอะไร • ที่ไหน • เมื่อไร • อย่างไร
                      </span>
                    </div>
                    <p className="text-[11px] text-purple-300/80">
                      กรอกข้อมูลเพื่อนำไปแสดงใต้อัลบั้ม และแปลงเป็น "ข่าวแผ่นเดียว (One-Page PR Flyer)" อัตโนมัติ
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-pink-300 font-medium group-hover:text-pink-200 shrink-0">
                  <span>{isNewsExpanded ? "ย่อส่วนนี้" : "เปิดเขียนข่าว"}</span>
                  {isNewsExpanded ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </div>
              </div>

              {/* Collapsible 5W1H Details */}
              {isNewsExpanded && (
                <div className="space-y-3 pt-2 border-t border-purple-800/40 animate-in fade-in duration-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Who */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-pink-200 flex items-center gap-1">
                        <span>👤 ใคร (Who)</span>
                        <span className="text-[10px] font-normal text-purple-300">
                          (ผู้บริหาร, คณะครู, นักเรียน, วิทยากร)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newsWho}
                        onChange={(e) => setNewsWho(e.target.value)}
                        placeholder="เช่น นายสมเกียรติ ผอ.วช.น่าน, คณะครู และนักเรียนแผนก..."
                        className="w-full rounded-xl border border-purple-800/60 bg-[#140832] px-3 py-1.5 text-xs text-white placeholder-purple-400/50 focus:border-pink-500 focus:outline-none"
                      />
                    </div>

                    {/* What */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-pink-200 flex items-center gap-1">
                        <span>🎯 ทำอะไร (What)</span>
                        <span className="text-[10px] font-normal text-purple-300">
                          (พิธีเปิด, อบรม, มอบรางวัล, ประชุม)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newsWhat}
                        onChange={(e) => setNewsWhat(e.target.value)}
                        placeholder="เช่น เป็นประธานในพิธีเปิดการอบรมเชิงปฏิบัติการ..."
                        className="w-full rounded-xl border border-purple-800/60 bg-[#140832] px-3 py-1.5 text-xs text-white placeholder-purple-400/50 focus:border-pink-500 focus:outline-none"
                      />
                    </div>

                    {/* Where */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-pink-200 flex items-center gap-1">
                        <span>📍 ที่ไหน (Where)</span>
                        <span className="text-[10px] font-normal text-purple-300">
                          (สถานที่จัดงาน)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newsWhere}
                        onChange={(e) => setNewsWhere(e.target.value)}
                        placeholder="เช่น ณ หอประชุมสารพัดช่างน่าน วิทยาลัยสารพัดช่างน่าน"
                        className="w-full rounded-xl border border-purple-800/60 bg-[#140832] px-3 py-1.5 text-xs text-white placeholder-purple-400/50 focus:border-pink-500 focus:outline-none"
                      />
                    </div>

                    {/* When */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-pink-200 flex items-center gap-1">
                        <span>📅 เมื่อไร (When)</span>
                        <span className="text-[10px] font-normal text-purple-300">
                          (วันที่และช่วงเวลา)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newsWhen}
                        onChange={(e) => setNewsWhen(e.target.value)}
                        placeholder="เช่น วันที่ 30 ตุลาคม 2569 เวลา 09.00 น."
                        className="w-full rounded-xl border border-purple-800/60 bg-[#140832] px-3 py-1.5 text-xs text-white placeholder-purple-400/50 focus:border-pink-500 focus:outline-none"
                      />
                    </div>

                    {/* Why */}
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-bold text-pink-200 flex items-center gap-1">
                        <span>💡 เพื่ออะไร / วัตถุประสงค์ (Why)</span>
                        <span className="text-[10px] font-normal text-purple-300">
                          (เป้าหมายหรือประโยชน์ที่ได้รับ)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newsWhy}
                        onChange={(e) => setNewsWhy(e.target.value)}
                        placeholder="เช่น เพื่อเสริมสร้างทักษะวิชาชีพและสมรรถนะการปฏิบัติงานจริงสู่ความเป็นเลิศ..."
                        className="w-full rounded-xl border border-purple-800/60 bg-[#140832] px-3 py-1.5 text-xs text-white placeholder-purple-400/50 focus:border-pink-500 focus:outline-none"
                      />
                    </div>

                    {/* How */}
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-bold text-pink-200 flex items-center gap-1">
                        <span>🌟 อย่างไร / บรรยากาศและผลลัพธ์ (How)</span>
                        <span className="text-[10px] font-normal text-purple-300">
                          (บรรยากาศ, จำนวนผู้ร่วมงาน, ผลสำเร็จ)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newsHow}
                        onChange={(e) => setNewsHow(e.target.value)}
                        placeholder="เช่น บรรยากาศเป็นไปด้วยความเรียบร้อย มีผู้เข้าร่วมกว่า 150 คน ได้รับความรู้เต็มพิกัด..."
                        className="w-full rounded-xl border border-purple-800/60 bg-[#140832] px-3 py-1.5 text-xs text-white placeholder-purple-400/50 focus:border-pink-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* AI Drafter Button & Headline */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="text-xs font-bold text-white flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-pink-400" />
                      <span>เนื้อหาข่าวประชาสัมพันธ์ฉบับเต็ม (Full PR News Body)</span>
                    </label>

                    <button
                      type="button"
                      onClick={handleAutoDraftNews}
                      className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-1 text-[11px] font-bold text-white shadow-md shadow-pink-500/25 hover:brightness-110 active:scale-95 transition-all"
                      title="กดเพื่อให้ระบบนำข้อมูล 5W1H ด้านบนมาร้อยเรียงเป็นเนื้อหาข่าวทางการให้อัตโนมัติ"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>✨ ช่วยร่างเนื้อหาข่าวอัตโนมัติ</span>
                    </button>
                  </div>

                  {/* News Body Textarea */}
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="พิมพ์หรือกดปุ่ม 'ช่วยร่างเนื้อหาข่าวอัตโนมัติ' ด้านบนเพื่อสร้างเนื้อข่าวภาษาทางการสำหรับนำไปแสดงใต้อัลบั้มและข่าวแผ่นเดียว..."
                    className="w-full rounded-2xl border border-purple-800/60 bg-[#140832] p-3 text-xs text-white placeholder-purple-400/40 focus:border-pink-500 focus:outline-none leading-relaxed"
                  />
                </div>
              )}
            </div>
          </div>

          {/* STEP 2: Activity Type & Progressive Disclosure */}
          <div className="space-y-3 pt-2 border-t border-purple-900/40">
            <span className="text-xs font-bold text-pink-300 uppercase tracking-wider flex items-center gap-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 text-white text-[10px] font-black">
                2
              </span>
              ประเภทกิจกรรม (การจัดกลุ่ม & ซิงค์)
            </span>

            {/* 4 Classification Radio Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label
                onClick={() => setAlbumType(AlbumType.ROUTINE)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                  albumType === AlbumType.ROUTINE
                    ? "border-cyan-500/70 bg-cyan-950/40 shadow-lg shadow-cyan-500/15"
                    : "border-purple-800/40 bg-[#190C3E]/60 hover:border-purple-600"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">📅 งานประจำ/ทั่วไป</span>
                  <input
                    type="radio"
                    name="albumType"
                    checked={albumType === AlbumType.ROUTINE}
                    onChange={() => setAlbumType(AlbumType.ROUTINE)}
                    className="accent-cyan-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-purple-300/70 leading-tight">
                  หน้าเสาธง/การสอน (ไม่ต้องระบุโครงการ)
                </p>
              </label>

              <label
                onClick={() => setAlbumType(AlbumType.PROJECT)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                  albumType === AlbumType.PROJECT
                    ? "border-pink-500/70 bg-pink-950/40 shadow-lg shadow-pink-500/20"
                    : "border-purple-800/40 bg-[#190C3E]/60 hover:border-purple-600"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">📁 โครงการตามแผนฯ</span>
                  <input
                    type="radio"
                    name="albumType"
                    checked={albumType === AlbumType.PROJECT}
                    onChange={() => setAlbumType(AlbumType.PROJECT)}
                    className="accent-pink-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-pink-300/80 leading-tight">
                  เชื่อมโยง npc_smartflow รายงาน 5 บท
                </p>
              </label>

              <label
                onClick={() => setAlbumType(AlbumType.ADHOC)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                  albumType === AlbumType.ADHOC
                    ? "border-amber-500/70 bg-amber-950/40 shadow-lg shadow-amber-500/15"
                    : "border-purple-800/40 bg-[#190C3E]/60 hover:border-purple-600"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">⚡ กิจกรรมเฉพาะกิจ</span>
                  <input
                    type="radio"
                    name="albumType"
                    checked={albumType === AlbumType.ADHOC}
                    onChange={() => setAlbumType(AlbumType.ADHOC)}
                    className="accent-amber-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400 leading-tight">
                  เร่งด่วน (ผูกโครงการย้อนหลังได้)
                </p>
              </label>

              <label
                onClick={() => setAlbumType(AlbumType.PORTFOLIO)}
                className={`cursor-pointer rounded-2xl border p-3 transition-all ${
                  albumType === AlbumType.PORTFOLIO
                    ? "border-indigo-500 bg-indigo-500/10 shadow-md shadow-indigo-500/10"
                    : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">🏛️ คลังภาพ PR</span>
                  <input
                    type="radio"
                    name="albumType"
                    checked={albumType === AlbumType.PORTFOLIO}
                    onChange={() => setAlbumType(AlbumType.PORTFOLIO)}
                    className="accent-indigo-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400 leading-tight">
                  ภาพอาคารสถานที่ / โดรน / บุคลากร
                </p>
              </label>
            </div>

            {/* PROGRESSIVE DISCLOSURE: SmartFlow Project Selector (Only visible if PROJECT is selected) */}
            {albumType === AlbumType.PROJECT && (
              <div className="rounded-2xl border-2 border-cyan-500/40 bg-gradient-to-br from-cyan-950/40 via-slate-900/90 to-purple-950/40 p-4 sm:p-5 space-y-3 animate-in fade-in duration-200 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300">
                      <FolderSync className="h-4 w-4 text-cyan-400" />
                    </div>
                    <div>
                      <label className="text-xs sm:text-sm font-bold text-cyan-200 flex items-center gap-1.5">
                        เลือกรหัสโครงการที่อนุมัติแล้ว (npc_smartflow){" "}
                        <span className="text-red-400">*</span>
                      </label>
                      <span className="text-[10px] text-cyan-400/80 font-medium">
                        ซิงค์อัตโนมัติจาก SmartFlow • ฝ่ายและแผนกจะถูกเติมให้อัตโนมัติ
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-cyan-500/20 border border-cyan-500/40 px-2.5 py-0.5 text-[11px] font-bold text-cyan-300">
                      {isProjectsLoading ? "กำลังโหลด..." : `${projects.length} โครงการ`}
                    </span>
                    <button
                      type="button"
                      onClick={() => loadProjects(true)}
                      disabled={isProjectsLoading || isSyncingProjects}
                      className="flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-900/40 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-800/60 hover:text-white transition-all disabled:opacity-50"
                      title="กดเพื่อดึงโครงการล่าสุดสดๆ จากระบบ npc_smartflow"
                    >
                      <RefreshCw className={`h-3 w-3 ${isSyncingProjects ? "animate-spin" : ""}`} />
                      <span>{isSyncingProjects ? "กำลังซิงค์..." : "ซิงค์สด"}</span>
                    </button>
                  </div>
                </div>

                {/* Custom Interactive Combobox for Project Selection */}
                {(() => {
                  const filtered = projects.filter((p) => {
                    if (!projectSearchTerm.trim()) return true;
                    const term = projectSearchTerm.toLowerCase();
                    return (
                      (p.projectCode && p.projectCode.toLowerCase().includes(term)) ||
                      (p.projectName && p.projectName.toLowerCase().includes(term)) ||
                      (p.divisionName && p.divisionName.toLowerCase().includes(term)) ||
                      (p.departmentName && p.departmentName.toLowerCase().includes(term)) ||
                      (p.ownerTeacherName && p.ownerTeacherName.toLowerCase().includes(term))
                    );
                  });

                  const currentSelectedProj = projects.find(
                    (p) => p.id === projectId || p.projectCode === projectId
                  );

                  return (
                    <div ref={projectDropdownRef} className="relative w-full">
                      {/* Trigger Button */}
                      <button
                        type="button"
                        onClick={() => setIsProjectDropdownOpen((prev) => !prev)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm transition-all ${
                          currentSelectedProj
                            ? "border-cyan-400 bg-cyan-950/70 text-white shadow-md shadow-cyan-500/10 ring-1 ring-cyan-400/30"
                            : "border-cyan-500/50 bg-slate-900/95 text-cyan-100 hover:border-cyan-400 hover:bg-slate-900"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {currentSelectedProj ? (
                            <>
                              <span className="shrink-0 font-mono font-bold text-cyan-300 bg-cyan-900/80 border border-cyan-400/50 px-2 py-0.5 rounded text-[11px]">
                                {currentSelectedProj.projectCode}
                              </span>
                              <span className="font-semibold text-white truncate">
                                {currentSelectedProj.projectName}
                              </span>
                            </>
                          ) : (
                            <span className="text-cyan-300/80">
                              {isProjectsLoading
                                ? "-- กำลังโหลดโครงการจาก npc_smartflow... --"
                                : `-- กรุณาเลือกโครงการ (${projects.length} โครงการ) --`}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {currentSelectedProj && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                setProjectId("");
                              }}
                              className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors"
                              title="ยกเลิกการเลือกโครงการ"
                            >
                              <X className="h-3.5 w-3.5" />
                            </span>
                          )}
                          <ChevronDown
                            className={`h-4 w-4 text-cyan-400 transition-transform duration-200 ${
                              isProjectDropdownOpen ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </button>

                      {/* Dropdown Menu Panel (Constrained strictly to container width) */}
                      {isProjectDropdownOpen && (
                        <div className="absolute top-full left-0 right-0 z-50 mt-1.5 rounded-2xl border-2 border-cyan-500/60 bg-[#0F172A] p-2.5 shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-top-2 duration-150 max-w-full">
                          {/* Search Input inside Dropdown */}
                          <div className="relative mb-2">
                            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-cyan-400/80" />
                            <input
                              type="text"
                              value={projectSearchTerm}
                              onChange={(e) => setProjectSearchTerm(e.target.value)}
                              placeholder="พิมพ์ค้นหารหัสโครงการ (เช่น PRJ-69, PRJ-70), ชื่อโครงการ..."
                              autoFocus
                              className="w-full rounded-xl border border-cyan-500/40 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                            />
                          </div>

                          {/* Filtered Projects Scrollable List */}
                          <div className="max-h-64 sm:max-h-80 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-800/60">
                            {filtered.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-400">
                                ไม่พบโครงการที่ตรงกับคำค้นหา "{projectSearchTerm}"
                              </div>
                            ) : (
                              filtered.map((proj) => {
                                const isSelected =
                                  proj.id === projectId || proj.projectCode === projectId;
                                return (
                                  <div
                                    key={proj.id}
                                    onClick={() => {
                                      handleProjectSelect(proj.id);
                                      setIsProjectDropdownOpen(false);
                                    }}
                                    className={`cursor-pointer rounded-xl p-2.5 text-left transition-all ${
                                      isSelected
                                        ? "bg-cyan-900/60 border border-cyan-400/60 shadow-sm"
                                        : "hover:bg-slate-800 hover:border hover:border-slate-700/60"
                                    }`}
                                  >
                                    {/* Top Line: Project Code badge, Division, Owner Teacher */}
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono font-bold text-cyan-300 bg-cyan-950/80 border border-cyan-500/40 px-2 py-0.5 rounded text-[11px]">
                                          {proj.projectCode}
                                        </span>
                                        <span className="text-[11px] text-cyan-200/90 font-medium">
                                          {proj.divisionName}
                                        </span>
                                      </div>

                                      {proj.ownerTeacherName && (
                                        <span className="text-[10px] text-slate-300 flex items-center gap-1">
                                          <User className="h-3 w-3 text-cyan-400" />
                                          <span>{proj.ownerTeacherName}</span>
                                        </span>
                                      )}
                                    </div>

                                    {/* Project Name: Fully legible, never cropped on the left */}
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-xs font-semibold text-white leading-relaxed break-words flex-1">
                                        {proj.projectName}
                                      </p>
                                      {isSelected && (
                                        <Check className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Selected Project Info Preview */}
                {(() => {
                  const selectedProj = projects.find((p) => p.id === projectId || p.projectCode === projectId);
                  if (!selectedProj) return null;
                  return (
                    <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/50 p-3 text-xs space-y-1.5 animate-in fade-in">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-cyan-300 bg-cyan-900/60 border border-cyan-400/40 px-2 py-0.5 rounded-md text-[11px]">
                          {selectedProj.projectCode}
                        </span>
                        {selectedProj.ownerTeacherName && (
                          <span className="text-[11px] text-cyan-200/90 flex items-center gap-1 font-medium">
                            <User className="h-3 w-3 text-cyan-400" />
                            {selectedProj.ownerTeacherName}
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-white text-xs sm:text-sm">
                        {selectedProj.projectName}
                      </p>
                      <p className="text-[11px] text-cyan-300/80">
                        {selectedProj.divisionName} {selectedProj.departmentName ? `• ${selectedProj.departmentName}` : ""}
                      </p>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Organizational Unit Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  ฝ่ายที่รับผิดชอบ
                </label>
                <select
                  value={divisionName}
                  onChange={(e) => handleDivisionChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  {Array.from(new Set([...NPC_DIVISIONS, divisionName].filter(Boolean))).map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  แผนกวิชา / งาน
                </label>
                <select
                  value={departmentName}
                  onChange={(e) => setDepartmentName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  {Array.from(new Set([...departmentsList, departmentName].filter(Boolean))).map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Shared Drive Target Path Preview Box */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px] truncate">
                <HardDrive className="h-4 w-4 text-cyan-400 shrink-0" />
                <span className="text-slate-500">Google Drive:</span>
                <span className="text-cyan-300 font-semibold truncate">
                  {drivePathPreview}
                </span>
              </div>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-cyan-400 border border-slate-700">
                Auto-Organized
              </span>
            </div>
          </div>

          {/* STEP 3: Batch Drag & Drop Zone */}
          <div className="space-y-3 pt-2 border-t border-purple-900/40">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-pink-300 uppercase tracking-wider flex items-center gap-1.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr from-pink-500 to-purple-600 text-white text-[10px] font-black">
                  3
                </span>
                เลือกและลากวางภาพถ่าย (Drag & Drop Photos)
              </span>
              {selectedFiles.length > 0 && (
                <span className="text-xs text-purple-300 font-medium">
                  {selectedFiles.length} รูป ({totalSizeMb} MB)
                </span>
              )}
            </div>

            {/* Dropzone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFiles(e.dataTransfer.files);
              }}
              className="cursor-pointer group flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-purple-800/60 bg-[#160B3A]/50 p-6 text-center transition-all hover:border-pink-500 hover:bg-pink-500/5"
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => handleFiles(e.target.files)}
                className="hidden"
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-pink-500/20 to-purple-600/30 text-pink-400 border border-pink-500/30 shadow-md group-hover:scale-110 transition-transform">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-white">
                คลิกเลือกรูปภาพ หรือ ลากไฟล์ภาพมาวางที่นี่
              </p>
              <p className="text-xs text-purple-400/80 mt-0.5">
                รองรับไฟล์ภาพ JPEG, PNG, WebP (ไม่จำกัดจำนวน รองรับ 100+ รูป)
              </p>
            </div>

            {/* Previews Grid */}
            {previewUrls.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-purple-300/80">
                  <span>ตัวอย่างภาพที่พร้อมอัปโหลด ({previewUrls.length} รูป):</span>
                  <button
                    onClick={() => {
                      previewUrls.forEach((u) => URL.revokeObjectURL(u));
                      setSelectedFiles([]);
                      setPreviewUrls([]);
                    }}
                    className="text-pink-400 hover:underline"
                  >
                    ลบทั้งหมด
                  </button>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-48 overflow-y-auto p-2 rounded-2xl border border-purple-800/50 bg-[#0F0728]/80">
                  {previewUrls.map((url, idx) => (
                    <div
                      key={idx}
                      className="group relative aspect-square rounded-xl overflow-hidden bg-[#180C3E] border border-purple-700/50"
                    >
                      <img
                        src={url}
                        alt="preview"
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFile(idx);
                        }}
                        className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity text-pink-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {selectedFiles.length > previewUrls.length && (
                    <div className="aspect-square rounded-xl bg-purple-900/40 border border-pink-500/40 flex flex-col items-center justify-center p-1 text-center">
                      <span className="text-xs font-black text-pink-300">
                        +{selectedFiles.length - previewUrls.length}
                      </span>
                      <span className="text-[9px] text-purple-200 leading-tight">
                        รูปพร้อมส่ง
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Smart Processing Automation Toggles */}
            <div className="rounded-2xl border border-purple-800/40 bg-[#160B3A]/70 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center gap-2 text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoOptimize}
                  onChange={(e) => setAutoOptimize(e.target.checked)}
                  className="rounded border-purple-700 bg-purple-950 text-pink-500 focus:ring-0 accent-pink-500"
                />
                <span className="flex items-center gap-1">
                  <FileImage className="h-3.5 w-3.5 text-pink-400" />
                  ย่อ WebP & HD 1920px
                </span>
              </label>

              <label className="flex items-center gap-2 text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runAiTagging}
                  onChange={(e) => setRunAiTagging(e.target.checked)}
                  className="rounded border-purple-700 bg-purple-950 text-pink-500 focus:ring-0 accent-pink-500"
                />
                <span className="flex items-center gap-1">
                  <Bot className="h-3.5 w-3.5 text-purple-400" />
                  คำบรรยาย AI (Gemini)
                </span>
              </label>

              <label className="flex items-center gap-2 text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendLineNotify}
                  onChange={(e) => setSendLineNotify(e.target.checked)}
                  className="rounded border-purple-700 bg-purple-950 text-pink-500 focus:ring-0 accent-pink-500"
                />
                <span className="flex items-center gap-1">
                  <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
                  ส่งแจ้งเตือนเข้ากลุ่ม LINE
                </span>
              </label>
            </div>
          </div>

          {/* Upload Progress Bar */}
          {isUploading && (
            <div className="space-y-2 rounded-2xl border border-pink-500/30 bg-pink-950/20 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-pink-300 font-semibold">
                  <Loader2 className="h-4 w-4 animate-spin text-pink-400" />
                  {uploadStatusText}
                </span>
                <span className="font-mono font-bold text-pink-400">
                  {uploadProgress}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#180C3E]">
                <div
                  className="h-full bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-t border-purple-900/40 bg-[#160B3A]/95 px-4 sm:px-6 py-3 sm:py-4 gap-2.5 sm:gap-0 shrink-0">
          <div className="text-xs text-purple-300/80 text-center sm:text-left">
            {selectedFiles.length > 0 ? (
              <span>
                พร้อมอัปโหลด: <strong className="text-white">{selectedFiles.length}</strong> ไฟล์ ({totalSizeMb} MB)
              </span>
            ) : (
              <span className="text-[11px] text-purple-400/60">
                เลือกรูปภาพเพื่อเริ่มอัปโหลด
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={onClose}
              disabled={isUploading}
              className="rounded-full border border-purple-700/60 bg-[#1F0F4C] px-4 py-2.5 text-xs font-semibold text-purple-200 hover:bg-[#2B1464] hover:text-white transition-colors disabled:opacity-50 shrink-0"
            >
              ยกเลิก
            </button>

            <button
              onClick={handleUploadSubmit}
              disabled={isUploading || selectedFiles.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-pink-500/30 transition-all hover:shadow-pink-500/50 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังอัปโหลด...</span>
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4 fill-white" />
                  <span>เริ่มอัปโหลดและซิงค์ (Upload & Sync)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
