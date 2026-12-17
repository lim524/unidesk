"use client";

import { useMemo, useState } from "react";
import {
  Check,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { authFetch } from "@/core/auth/auth-fetch";
import { useUnidesk } from "@/core/store/UnideskStoreProvider";
import {
  downloadSampleRosterXlsx,
  parsePlainTextLocally,
  parseSpreadsheetFile,
  type ImportedStudentDraft,
} from "@/domains/students/roster-import";
import {
  UNIVERSAL_ACCEPT,
  decodeTextFile,
  extractRosterFromDocumentTables,
  isDocxFile,
  isHwpxFile,
  isImageFile,
  isLegacyHwpFile,
  isPdfFile,
  isSpreadsheetFile,
  isTextLikeFile,
  parseDocxFile,
  parseHwpxFile,
} from "@/domains/files/universal-file-parser";
import { imageData, readSource } from "@/domains/typing/typing-upload";

interface RosterImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: (summary: { addedClasses: number; addedStudents: number; skippedDuplicates: number }) => void;
}

export function RosterImportModal({ open, onClose, onImported }: RosterImportModalProps) {
  const { state, bulkImportRosterDirect } = useUnidesk();
  const [inputTab, setInputTab] = useState<"file" | "paste">("file");
  const [defaultClassName, setDefaultClassName] = useState(state.classes[0]?.name || "신규 반");
  const [pasteText, setPasteText] = useState("");
  const [drafts, setDrafts] = useState<ImportedStudentDraft[]>([]);
  const [busyMsg, setBusyMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [dragging, setDragging] = useState(false);

  const normalizeKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();

  const existingClassKeys = useMemo(
    () => new Set(state.classes.map(c => normalizeKey(c.name))),
    [state.classes]
  );

  const existingStudentKeys = useMemo(() => {
    const classNameById = new Map(state.classes.map(c => [c.id, c.name]));
    return new Set(
      state.students.map(s => `${normalizeKey(classNameById.get(s.classId) || "")}::${normalizeKey(s.name)}`)
    );
  }, [state.classes, state.students]);

  const isDuplicateDraft = (d: ImportedStudentDraft) =>
    existingStudentKeys.has(`${normalizeKey(d.className)}::${normalizeKey(d.name)}`);

  const selectedDrafts = useMemo(() => drafts.filter(d => d.selected && d.name.trim()), [drafts]);

  const newClassesCount = useMemo(() => {
    const uniqueNew = new Set<string>();
    for (const d of selectedDrafts) {
      const k = normalizeKey(d.className);
      if (k && !existingClassKeys.has(k)) uniqueNew.add(k);
    }
    return uniqueNew.size;
  }, [selectedDrafts, existingClassKeys]);

  if (!open) return null;

  function appendDrafts(incoming: ImportedStudentDraft[]) {
    if (!incoming.length) return;
    setDrafts(prev => {
      const seen = new Set(prev.map(d => `${normalizeKey(d.className)}::${normalizeKey(d.name)}`));
      const next = [...prev];
      for (const item of incoming) {
        const key = `${normalizeKey(item.className)}::${normalizeKey(item.name)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const dup = existingStudentKeys.has(key);
        next.push({ ...item, selected: !dup });
      }
      return next;
    });
  }

  async function extractViaAi(payload: {
    image?: string;
    mimeType?: string;
    text?: string;
    filename: string;
  }): Promise<ImportedStudentDraft[]> {
    const res = await authFetch("/api/students/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        defaultClassName,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      students?: ImportedStudentDraft[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `명단 인식 실패 (HTTP ${res.status})`);
    }
    return Array.isArray(data.students) ? data.students : [];
  }

  async function processFiles(files: File[]) {
    if (!files.length) return;
    setErrorMsg("");
    setStatusMsg("");
    let totalAdded = 0;

    try {
      for (const file of files) {
        if (file.size > 30 * 1024 * 1024) {
          throw new Error(`${file.name}: 파일 크기는 30MB 이하로 올려 주세요.`);
        }

        if (isLegacyHwpFile(file)) {
          throw new Error(
            `${file.name}: 구형 .hwp 파일은 한글에서 [다른 이름으로 저장 → .hwpx 또는 .pdf]로 변환해 올려 주세요.`
          );
        }

        if (isSpreadsheetFile(file)) {
          setBusyMsg(`${file.name} 스프레드시트 분석 중…`);
          const parsed = await parseSpreadsheetFile(file, defaultClassName);
          if (parsed.students.length > 0) {
            appendDrafts(parsed.students);
            totalAdded += parsed.students.length;
          } else if (parsed.rawTextForAi.trim()) {
            setBusyMsg(`${file.name} 비정형 표 AI 분석 중…`);
            const aiRows = await extractViaAi({
              text: parsed.rawTextForAi,
              filename: file.name,
            });
            appendDrafts(aiRows);
            totalAdded += aiRows.length;
          }
        } else if (isHwpxFile(file) || isDocxFile(file)) {
          const isHwpx = isHwpxFile(file);
          setBusyMsg(`${file.name} ${isHwpx ? "한글(HWPX)" : "워드(DOCX)"} 문서 분석 중…`);
          const parsed = isHwpx ? await parseHwpxFile(file) : await parseDocxFile(file);
          const fromTables = extractRosterFromDocumentTables(parsed.tables, defaultClassName, file.name);
          if (fromTables.length > 0) {
            appendDrafts(fromTables);
            totalAdded += fromTables.length;
          } else {
            const localText = parsePlainTextLocally(parsed.fullText, defaultClassName, file.name);
            if (localText.length > 0) {
              appendDrafts(localText);
              totalAdded += localText.length;
            } else if (parsed.fullText.trim()) {
              setBusyMsg(`${file.name} 문서 내용 AI 명단 추출 중…`);
              const aiRows = await extractViaAi({
                text: parsed.fullText,
                filename: file.name,
              });
              appendDrafts(aiRows);
              totalAdded += aiRows.length;
            }
          }
        } else if (isPdfFile(file)) {
          setBusyMsg(`${file.name} PDF 페이지 렌더링 중…`);
          const pages = await readSource(file);
          const capped = pages.slice(0, 10);
          for (let i = 0; i < capped.length; i++) {
            setBusyMsg(`${file.name} (${i + 1}/${capped.length}쪽) AI 명단 인식 중…`);
            const aiRows = await extractViaAi({
              image: capped[i].image.split(",")[1],
              mimeType: "image/jpeg",
              filename: capped[i].name,
            });
            appendDrafts(aiRows);
            totalAdded += aiRows.length;
          }
          if (pages.length > 10) {
            setStatusMsg("PDF는 한 번에 최대 10페이지까지 인식합니다.");
          }
        } else if (isImageFile(file)) {
          setBusyMsg(`${file.name} 이미지 AI 명단 인식 중…`);
          const dataUrl = await imageData(file, 1600);
          const aiRows = await extractViaAi({
            image: dataUrl.split(",")[1],
            mimeType: "image/jpeg",
            filename: file.name,
          });
          appendDrafts(aiRows);
          totalAdded += aiRows.length;
        } else if (isTextLikeFile(file)) {
          setBusyMsg(`${file.name} 텍스트 명단 분석 중…`);
          const content = await decodeTextFile(file);
          const local = parsePlainTextLocally(content, defaultClassName, file.name);
          if (local.length > 0) {
            appendDrafts(local);
            totalAdded += local.length;
          } else if (content.trim()) {
            const aiRows = await extractViaAi({ text: content, filename: file.name });
            appendDrafts(aiRows);
            totalAdded += aiRows.length;
          }
        } else {
          throw new Error(
            `${file.name}: 지원하지 않는 형식입니다. (엑셀, CSV, HWPX, DOCX, PDF, JPG/PNG/WebP/HEIC, TXT 지원)`
          );
        }
      }

      if (totalAdded === 0) {
        setErrorMsg("파일에서 학생 이름을 찾지 못했습니다. 열 제목(반 이름, 학생 이름)이 보이거나 선명한 파일인지 확인해 주세요.");
      } else {
        setStatusMsg(`${totalAdded}명의 학생 정보를 추출했습니다. 아래 표에서 확인·수정 후 일괄 등록하세요.`);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "파일 처리 중 오류가 발생했습니다.");
    } finally {
      setBusyMsg("");
    }
  }

  async function handleParsePaste(useAi: boolean) {
    if (!pasteText.trim()) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      if (!useAi) {
        const local = parsePlainTextLocally(pasteText, defaultClassName, "텍스트 붙여넣기");
        if (local.length > 0) {
          appendDrafts(local);
          setStatusMsg(`텍스트에서 ${local.length}명을 즉시 인식했습니다.`);
          return;
        }
      }
      setBusyMsg("AI로 텍스트 명단 분석 중…");
      const aiRows = await extractViaAi({
        text: pasteText,
        filename: "텍스트 붙여넣기",
      });
      if (!aiRows.length) {
        setErrorMsg("입력된 텍스트에서 학생 명단을 찾지 못했습니다.");
      } else {
        appendDrafts(aiRows);
        setStatusMsg(`AI가 ${aiRows.length}명의 학생 정보를 정리했습니다.`);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "텍스트 분석에 실패했습니다.");
    } finally {
      setBusyMsg("");
    }
  }

  function updateDraft(id: string, patch: Partial<ImportedStudentDraft>) {
    setDrafts(prev => prev.map(d => (d.id === id ? { ...d, ...patch } : d)));
  }

  function handleCommitImport() {
    if (!selectedDrafts.length) return;
    const summary = bulkImportRosterDirect(
      selectedDrafts.map(d => ({
        className: d.className,
        name: d.name,
        grade: d.grade,
        schoolName: d.schoolName,
        parentKakaoName: d.parentKakaoName,
        parentPhone: d.parentPhone,
        aiMemo: d.aiMemo,
      }))
    );
    onImported?.(summary);
    setDrafts([]);
    setPasteText("");
    setStatusMsg("");
    setErrorMsg("");
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="파일로 학생·반 일괄 등록"
      onClick={e => {
        if (e.target === e.currentTarget && !busyMsg) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-[min(960px,96vw)] flex-col border border-black bg-white text-black shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] px-6 py-4">
          <div>
            <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
              <span className="inline-block h-1.5 w-1.5 bg-accent" />
              MULTI-FORMAT ROSTER IMPORTER
            </div>
            <h2 className="mt-1 text-base font-semibold tracking-[-0.02em] text-black">
              엑셀 · 한글(HWPX) · 워드(DOCX) · PDF · 이미지로 한 번에 등록
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={downloadSampleRosterXlsx}
              className="inline-flex items-center gap-1.5 border border-[#D1D1D1] bg-white px-3 py-1.5 text-[11px] text-black transition-colors hover:border-black"
            >
              <FileSpreadsheet size={13} /> 샘플 엑셀 (.xlsx)
            </button>
            <button
              type="button"
              disabled={!!busyMsg}
              onClick={onClose}
              aria-label="닫기"
              className="p-1.5 text-[#757575] transition-colors hover:text-black disabled:opacity-40"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Input Mode Switcher + Default Class */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-3">
            <div className="flex items-center gap-5 text-xs">
              <button
                type="button"
                onClick={() => setInputTab("file")}
                className={`pb-1 transition-colors ${
                  inputTab === "file"
                    ? "border-b-2 border-accent font-semibold text-black"
                    : "text-[#757575] hover:text-black"
                }`}
              >
                01 파일 업로드 (엑셀 · PDF · 이미지)
              </button>
              <button
                type="button"
                onClick={() => setInputTab("paste")}
                className={`pb-1 transition-colors ${
                  inputTab === "paste"
                    ? "border-b-2 border-accent font-semibold text-black"
                    : "text-[#757575] hover:text-black"
                }`}
              >
                02 텍스트 붙여넣기 (카톡 · 메모)
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs">
              <span className="font-mono-tabular text-[10px] text-[#A9A9A9]">기본 반 (미지정 시)</span>
              <input
                type="text"
                value={defaultClassName}
                onChange={e => setDefaultClassName(e.target.value)}
                placeholder="신규 반"
                className="w-36 border-b border-[#D1D1D1] bg-transparent py-0.5 text-xs font-medium text-black focus:border-black focus:outline-none"
              />
            </label>
          </div>

          {/* Input Zone */}
          {inputTab === "file" ? (
            <label
              onDragOver={e => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={e => {
                e.preventDefault();
                setDragging(false);
                if (!busyMsg) void processFiles(Array.from(e.dataTransfer.files ?? []));
              }}
              className={`relative flex cursor-pointer flex-col items-center justify-center gap-2.5 border border-dashed px-6 py-8 text-center transition-colors ${
                dragging
                  ? "border-accent bg-[#FAFAFA]"
                  : "border-[#A9A9A9] bg-[#FAFAFA] hover:border-black hover:bg-white"
              }`}
            >
              <Upload size={22} className="text-accent" />
              <div className="text-xs font-semibold text-black">
                명단 파일을 끌어다 놓거나 클릭해 선택하세요 (여러 파일 동시 선택 가능)
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 font-mono-tabular text-[10px] text-[#757575]">
                <span className="inline-flex items-center gap-1 border border-[#E8E8E8] bg-white px-2 py-0.5">
                  <FileSpreadsheet size={11} /> XLSX · XLS · CSV
                </span>
                <span className="inline-flex items-center gap-1 border border-[#E8E8E8] bg-white px-2 py-0.5">
                  <FileText size={11} /> HWPX · DOCX · PDF · TXT
                </span>
                <span className="inline-flex items-center gap-1 border border-[#E8E8E8] bg-white px-2 py-0.5">
                  <ImageIcon size={11} /> JPG · PNG · WebP · HEIC
                </span>
              </div>
              <p className="text-[11px] text-[#A9A9A9]">
                엑셀·CSV·한글(HWPX)·워드(DOCX) 표는 0토큰 즉시 파싱, PDF·아이폰 사진(HEIC)·비정형 문서는 AI가 자동 추출합니다.
              </p>
              <input
                type="file"
                multiple
                disabled={!!busyMsg}
                accept={UNIVERSAL_ACCEPT}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onChange={e => {
                  void processFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={5}
                value={pasteText}
                disabled={!!busyMsg}
                onChange={e => setPasteText(e.target.value)}
                placeholder={`예시 1) 고1 심화 A반: 홍길동(세화고), 김영희(반포고)\n예시 2) 고2 내신반\n이철수, 휘문고, 010-1234-5678\n박영수, 경기고, 010-2345-6789`}
                className="w-full border border-[#D1D1D1] bg-[#FAFAFA] p-3 text-xs leading-relaxed text-black placeholder:text-[#A9A9A9] focus:border-black focus:bg-white focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={!!busyMsg || !pasteText.trim()}
                  onClick={() => void handleParsePaste(false)}
                  className="border border-black bg-white px-3.5 py-1.5 text-xs font-medium text-black transition-colors hover:bg-black hover:text-white disabled:opacity-40"
                >
                  빠른 텍스트 인식
                </button>
                <button
                  type="button"
                  disabled={!!busyMsg || !pasteText.trim()}
                  onClick={() => void handleParsePaste(true)}
                  className="inline-flex items-center gap-1.5 bg-black px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-40"
                >
                  <Sparkles size={12} /> AI로 정밀 분석
                </button>
              </div>
            </div>
          )}

          {/* Status / Busy / Error */}
          {(busyMsg || errorMsg || statusMsg) && (
            <div
              className={`flex items-center gap-2 border-l-2 px-3.5 py-2.5 text-xs ${
                errorMsg
                  ? "border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]"
                  : "border-accent bg-[#FAFAFA] text-black"
              }`}
            >
              {busyMsg && <Loader2 size={13} className="animate-spin text-accent" />}
              <span>{busyMsg || errorMsg || statusMsg}</span>
            </div>
          )}

          {/* Extracted Preview Table */}
          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[11px]">
                  <span className="font-semibold text-black">추출 {drafts.length}명</span>
                  <span className="text-accent">선택 {selectedDrafts.length}명</span>
                  {newClassesCount > 0 && (
                    <span className="text-[#757575]">· 신규 반 {newClassesCount}개 자동 생성</span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] text-[#757575]">
                  <button
                    type="button"
                    onClick={() => setDrafts(prev => prev.map(d => ({ ...d, selected: true })))}
                    className="underline underline-offset-2 hover:text-black"
                  >
                    전체 선택
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrafts(prev => prev.map(d => ({ ...d, selected: false })))}
                    className="underline underline-offset-2 hover:text-black"
                  >
                    전체 해제
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrafts([]);
                      setStatusMsg("");
                    }}
                    className="underline underline-offset-2 hover:text-[#B91C1C]"
                  >
                    목록 비우기
                  </button>
                </div>
              </div>

              <div className="max-h-[34vh] overflow-auto border border-[#E8E8E8]">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-[#FAFAFA]">
                    <tr className="border-b border-[#E8E8E8] font-mono-tabular text-[10px] text-[#757575]">
                      <th className="w-8 px-2.5 py-2 text-center">선택</th>
                      <th className="px-2.5 py-2">반 이름</th>
                      <th className="px-2.5 py-2">학생 이름</th>
                      <th className="w-16 px-2.5 py-2">학년</th>
                      <th className="px-2.5 py-2">학교</th>
                      <th className="px-2.5 py-2">학부모 카톡명</th>
                      <th className="px-2.5 py-2">연락처</th>
                      <th className="w-9 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8E8] bg-white">
                    {drafts.map(row => {
                      const dup = isDuplicateDraft(row);
                      const isNewClass =
                        Boolean(row.className.trim()) && !existingClassKeys.has(normalizeKey(row.className));
                      return (
                        <tr key={row.id} className={dup ? "bg-[#FAFAFA] opacity-70" : ""}>
                          <td className="px-2.5 py-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={e => updateDraft(row.id, { selected: e.target.checked })}
                              className="accent-accent"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="flex items-center gap-1">
                              <input
                                value={row.className}
                                onChange={e => updateDraft(row.id, { className: e.target.value })}
                                className="w-full border-b border-transparent bg-transparent py-0.5 text-xs text-black focus:border-black focus:outline-none"
                              />
                              {isNewClass && (
                                <span className="shrink-0 bg-accent px-1 py-0.5 font-mono-tabular text-[9px] font-semibold text-accent-fg">
                                  NEW
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="flex items-center gap-1">
                              <input
                                value={row.name}
                                onChange={e => updateDraft(row.id, { name: e.target.value })}
                                className="w-full border-b border-transparent bg-transparent py-0.5 text-xs font-semibold text-black focus:border-black focus:outline-none"
                              />
                              {dup && (
                                <span className="shrink-0 font-mono-tabular text-[9px] text-[#A9A9A9]">중복</span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={row.grade}
                              onChange={e => updateDraft(row.id, { grade: e.target.value })}
                              className="w-full border-b border-transparent bg-transparent py-0.5 font-mono-tabular text-xs text-black focus:border-black focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={row.schoolName}
                              onChange={e => updateDraft(row.id, { schoolName: e.target.value })}
                              placeholder="—"
                              className="w-full border-b border-transparent bg-transparent py-0.5 text-xs text-black placeholder:text-[#D1D1D1] focus:border-black focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={row.parentKakaoName}
                              onChange={e => updateDraft(row.id, { parentKakaoName: e.target.value })}
                              className="w-full border-b border-transparent bg-transparent py-0.5 text-xs text-black focus:border-black focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              value={row.parentPhone}
                              onChange={e => updateDraft(row.id, { parentPhone: e.target.value })}
                              placeholder="—"
                              className="w-full border-b border-transparent bg-transparent py-0.5 font-mono-tabular text-xs text-black placeholder:text-[#D1D1D1] focus:border-black focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              aria-label="행 삭제"
                              onClick={() => setDrafts(prev => prev.filter(d => d.id !== row.id))}
                              className="text-[#A9A9A9] hover:text-[#B91C1C]"
                            >
                              <Trash2 size={12} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] bg-[#FAFAFA] px-6 py-3.5">
          <span className="text-[11px] text-[#757575]">
            없는 반은 자동으로 생성되며, 표 안의 모든 항목을 클릭해 바로 수정할 수 있습니다.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!!busyMsg}
              onClick={onClose}
              className="border border-[#D1D1D1] bg-white px-4 py-2 text-xs text-[#757575] transition-colors hover:border-black hover:text-black disabled:opacity-40"
            >
              취소
            </button>
            <button
              type="button"
              disabled={!!busyMsg || selectedDrafts.length === 0}
              onClick={handleCommitImport}
              className="inline-flex items-center gap-1.5 bg-black px-5 py-2 font-mono-tabular text-xs font-medium text-white transition-colors hover:bg-accent-hover hover:text-accent-hover-fg disabled:opacity-35"
            >
              <Check size={13} /> 선택한 {selectedDrafts.length}명 일괄 등록
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
