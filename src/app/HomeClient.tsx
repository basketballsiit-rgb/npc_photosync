"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { FilterBar, FilterState } from "@/components/gallery/FilterBar";
import { AlbumCard, AlbumCardData } from "@/components/gallery/AlbumCard";
import { RetroactiveLinkModal } from "@/components/gallery/RetroactiveLinkModal";
import { QuickUploadModal } from "@/components/upload/QuickUploadModal";
import {
  Sparkles,
  FileCheck2,
  Loader2,
  SearchX,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";
import { getAcademicTermInfo } from "@/lib/academic-utils";
import { apiUrl } from "@/lib/basepath";

export default function HomePage() {
  const initialTerm = getAcademicTermInfo();

  const [filters, setFilters] = useState<FilterState>({
    search: "",
    albumType: "ALL",
    academicYear: initialTerm.academicYear, // Year 2569 (Current Year by default)
    semester: "ALL", // Default to entire current academic year
    divisionName: "ALL",
    departmentName: "ALL",
  });

  const [albums, setAlbums] = useState<AlbumCardData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(24);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedAlbumToLink, setSelectedAlbumToLink] = useState<AlbumCardData | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  const fetchAlbums = useCallback(async (isRetry = false) => {
    setIsLoading(true);
    if (!isRetry) setFetchError(null);
    try {
      const params = new URLSearchParams();
      if (filters.search) params.set("q", filters.search);
      if (filters.albumType && filters.albumType !== "ALL") {
        params.set("albumType", filters.albumType);
      }
      if (filters.academicYear && filters.academicYear !== "ALL") {
        params.set("academicYear", String(filters.academicYear));
      }
      if (filters.semester && filters.semester !== "ALL") {
        params.set("semester", String(filters.semester));
      }
      if (filters.divisionName && filters.divisionName !== "ALL") {
        params.set("divisionName", filters.divisionName);
      }
      if (filters.departmentName && filters.departmentName !== "ALL") {
        params.set("departmentName", filters.departmentName);
      }
      params.set("sortBy", "latest");
      params.set("page", String(currentPage));
      params.set("limit", String(itemsPerPage));

      const res = await fetch(apiUrl(`/api/albums?${params.toString()}`), {
        cache: "no-store",
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();

      if (data.success && Array.isArray(data.data)) {
        setAlbums(data.data);
        setTotalCount(data.pagination?.total ?? data.data.length);
        setTotalPages(Math.max(1, data.pagination?.totalPages ?? 1));
        setFetchError(null);
      } else {
        throw new Error(data.error || "รูปแบบข้อมูลจากระบบไม่ถูกต้อง");
      }
    } catch (err: any) {
      console.error("Failed to fetch albums:", err);
      // If first attempt failed, auto-retry once after 1.5s (helps during PM2 reload)
      if (!isRetry) {
        setTimeout(() => {
          fetchAlbums(true);
        }, 1500);
      } else {
        setFetchError(err?.message || "ไม่สามารถเชื่อมต่อกับฐานข้อมูลคลังภาพได้");
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters, currentPage, itemsPerPage]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchAlbums();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchAlbums]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("upload") === "true") {
        setIsUploadModalOpen(true);
        window.history.replaceState({}, "", window.location.pathname);
      }
    }

    // Dynamically sync configured current term from database if available
    fetch(apiUrl("/api/admin/academic-terms"))
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.currentTerm) {
          const { academicYear } = data.currentTerm;
          setFilters((prev) => {
            if (prev.academicYear !== academicYear) {
              return {
                ...prev,
                academicYear,
                semester: "ALL",
              };
            }
            return prev;
          });
        }
      })
      .catch((err) => console.warn("Failed to sync current academic term:", err));
  }, []);

  const handleFilterChange = (newFilters: Partial<FilterState>) => {
    setCurrentPage(1);
    setFilters((prev) => ({ ...prev, ...newFilters }));
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 260, behavior: "smooth" });
    }
  };

  const handleLinkSuccess = () => {
    fetchAlbums();
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col">
      {/* Global Navigation */}
      <Navbar onQuickUploadClick={() => setIsUploadModalOpen(true)} />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Hero Banner with Cosmic Ambient Glow */}
        <section className="relative overflow-hidden rounded-3xl border border-purple-800/40 bg-gradient-to-br from-[#160B3A]/90 via-[#1C0D4A]/80 to-[#0F0728]/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          {/* Ambient Cosmic Orbs */}
          <div className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-gradient-to-tr from-pink-500/25 to-purple-600/20 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 h-80 w-80 rounded-full bg-gradient-to-br from-cyan-500/20 to-blue-600/20 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500/15 via-purple-500/15 to-cyan-500/15 px-3.5 py-1 text-xs font-semibold text-pink-300 border border-pink-500/30 shadow-sm backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5 text-pink-400" />
                <span>วิทยาลัยสารพัดช่างน่าน • Nan Polytechnic College</span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                NPC_PhotoSync{" "}
                <span className="bg-gradient-to-r from-pink-400 via-rose-300 to-cyan-300 bg-clip-text text-transparent">
                  PR Cloud
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-purple-200/80 leading-relaxed font-light">
                ระบบจัดการคลังภาพกิจกรรมดิจิทัลและซิงโครไนซ์อัตโนมัติ 2 ทาง เชื่อมโยงระบบรายงานสรุปโครงการ 5 บท{" "}
                <span className="font-semibold text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded-md border border-cyan-500/30">
                  npc_smartflow
                </span>{" "}
                และจัดเก็บต้นฉบับคมชัดสูงบน Google Shared Drive
              </p>
            </div>
          </div>
        </section>

        {/* Smart Filter Bar */}
        <FilterBar
          filters={filters}
          onFilterChange={handleFilterChange}
          totalCount={totalCount}
        />

        {/* Album Discovery Grid */}
        <section className="space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-purple-300">
              <Loader2 className="h-8 w-8 animate-spin text-pink-400 mb-3" />
              <p className="text-sm font-medium">กำลังโหลดคลังภาพกิจกรรม...</p>
            </div>
          ) : fetchError ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-red-500/30 bg-red-950/20 py-16 px-4 text-center backdrop-blur-md">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-rose-900/60 to-pink-900/40 border border-rose-700/50 text-rose-400 mb-4 shadow-lg shadow-rose-900/40">
                <AlertCircle className="h-8 w-8 text-rose-400" />
              </div>
              <h3 className="text-lg font-bold text-white">กำลังเชื่อมต่อกับเซิร์ฟเวอร์</h3>
              <p className="text-xs sm:text-sm text-rose-200/80 max-w-md mt-1 mb-5">
                ระบบอาจอยู่ระหว่างการรีสตาร์ตหรืออัปเดตเวอร์ชัน กรุณากดปุ่มเพื่อลองใหม่อีกครั้ง
              </p>
              <button
                onClick={() => fetchAlbums()}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-rose-600 px-6 py-2.5 text-xs font-bold text-white hover:opacity-90 shadow-lg shadow-pink-500/30 transition-all"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>ลองโหลดใหม่อีกครั้ง</span>
              </button>
            </div>
          ) : albums.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-purple-800/40 bg-[#12082B]/60 py-20 px-4 text-center backdrop-blur-md">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-900/60 to-pink-900/40 border border-purple-700/50 text-pink-400 mb-4 shadow-lg shadow-purple-900/40">
                <SearchX className="h-8 w-8 text-pink-400" />
              </div>
              <h3 className="text-lg font-bold text-white">ไม่พบอัลบั้มกิจกรรม</h3>
              <p className="text-xs sm:text-sm text-purple-300/80 max-w-md mt-1 mb-5">
                ไม่พบข้อมูลอัลบั้มที่ตรงกับเงื่อนไขการค้นหา คุณสามารถลองล้างตัวกรองหรือสร้างอัลบั้มใหม่ได้ทันที
              </p>
              <button
                onClick={() => {
                  setCurrentPage(1);
                  setFilters({
                    search: "",
                    albumType: "ALL",
                    academicYear: initialTerm.academicYear,
                    semester: "ALL",
                    divisionName: "ALL",
                    departmentName: "ALL",
                  });
                }}
                className="rounded-full border border-purple-700/60 bg-[#1E0F4B] px-5 py-2.5 text-xs font-semibold text-purple-200 hover:bg-[#281464] hover:text-white transition-all shadow-md"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                {albums.map((album) => (
                  <AlbumCard
                    key={album.id}
                    album={album}
                    onRetroactiveLinkClick={(target) =>
                      setSelectedAlbumToLink(target)
                    }
                  />
                ))}
              </div>

              {/* Pagination & Items Per Page Controls */}
              {totalCount > 0 && (
                <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-purple-800/40 bg-[#140A32]/75 px-4 py-3.5 text-xs text-purple-200 backdrop-blur-md">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-purple-300/90">
                      แสดงลำดับที่{" "}
                      <span className="font-bold text-white">
                        {(currentPage - 1) * itemsPerPage + 1}
                      </span>
                      –
                      <span className="font-bold text-white">
                        {Math.min(currentPage * itemsPerPage, totalCount)}
                      </span>{" "}
                      จากทั้งหมด{" "}
                      <span className="font-bold text-pink-400">{totalCount}</span>{" "}
                      อัลบั้ม
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className="text-purple-400">แสดงหน้าละ:</span>
                      <select
                        value={itemsPerPage}
                        onChange={(e) => {
                          setItemsPerPage(parseInt(e.target.value, 10));
                          setCurrentPage(1);
                        }}
                        className="rounded-lg border border-purple-700/60 bg-[#1E0F4B] px-2 py-1 text-xs font-semibold text-white focus:border-pink-500 focus:outline-none"
                      >
                        <option value={24}>24 อัลบั้ม</option>
                        <option value={48}>48 อัลบั้ม</option>
                        <option value={100}>100 อัลบั้ม</option>
                        <option value={200}>ทั้งหมด (สูงสุด 200)</option>
                      </select>
                    </div>
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePageChange(currentPage - 1)}
                        disabled={currentPage <= 1}
                        className="inline-flex items-center gap-1 rounded-xl border border-purple-700/50 bg-[#1E0F4B] px-3 py-1.5 font-semibold text-purple-200 hover:bg-[#2A1666] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-all"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>ก่อนหน้า</span>
                      </button>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                          .filter((p) => {
                            if (totalPages <= 7) return true;
                            return (
                              p === 1 ||
                              p === totalPages ||
                              Math.abs(p - currentPage) <= 1
                            );
                          })
                          .map((p, idx, arr) => (
                            <React.Fragment key={p}>
                              {idx > 0 && arr[idx - 1] !== p - 1 && (
                                <span className="px-1 text-purple-400">…</span>
                              )}
                              <button
                                type="button"
                                onClick={() => handlePageChange(p)}
                                className={`min-w-[32px] h-8 rounded-xl px-2 font-bold transition-all ${
                                  p === currentPage
                                    ? "bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-md shadow-pink-500/30"
                                    : "border border-purple-800/50 bg-[#1A0E44] text-purple-300 hover:bg-[#281663] hover:text-white"
                                }`}
                              >
                                {p}
                              </button>
                            </React.Fragment>
                          ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePageChange(currentPage + 1)}
                        disabled={currentPage >= totalPages}
                        className="inline-flex items-center gap-1 rounded-xl border border-purple-700/50 bg-[#1E0F4B] px-3 py-1.5 font-semibold text-purple-200 hover:bg-[#2A1666] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-all"
                      >
                        <span>ถัดไป</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {/* Retroactive Project Link Modal */}
      <RetroactiveLinkModal
        isOpen={!!selectedAlbumToLink}
        onClose={() => setSelectedAlbumToLink(null)}
        album={selectedAlbumToLink}
        onLinkSuccess={handleLinkSuccess}
      />

      {/* Quick Upload Modal */}
      <QuickUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onSuccess={() => fetchAlbums()}
      />

      {/* Footer */}
      <footer className="mt-auto border-t border-purple-900/30 bg-[#0F0728]/80 py-6 text-center text-xs text-purple-300/70 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white">NPC_PhotoSync</span>
            <span>• วิทยาลัยสารพัดช่างน่าน (Nan Polytechnic College)</span>
          </div>
          <div className="text-[11px] text-purple-400/60">
            งานศูนย์ดิจิทัลและสื่อสารองค์กร • สำนักงานคณะกรรมการการอาชีวศึกษา (สอศ.)
          </div>
        </div>
      </footer>
    </div>
  );
}
