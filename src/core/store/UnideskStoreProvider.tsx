"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createInitialSeedState, todayIso } from "../data/seed-data";
import { authFetch } from "../auth/auth-fetch";
import { useAuth } from "../auth/AuthProvider";
import { getSupabaseBrowserClient } from "../supabase/client";
import { applyAccentPreset, DEFAULT_ACCENT_ID } from "../theme/accent-presets";
import {
  ACADEMY_PRESETS,
  getDefaultBlockConfig,
  normalizeBlockConfig,
} from "../blocks/academy-blocks";
import type {
  AcademySettings,
  AiActionLogEntry,
  AiActionPayload,
  CopilotMessage,
  DailyLearningRecord,
  DocumentInstance,
  ExamPaperStyle,
  KakaoJob,
  MathProblemItem,
  PermissionTier,
  StudentRecord,
  UnideskState,
  UniversalTemplate,
  WorkspaceMemo,
} from "../types";

const LEGACY_STORAGE_KEYS = ["unidesk:v2.5:state", "unidesk:v2.4:state"];
const SEED_CLASS_IDS = new Set(["cls-1", "cls-2", "cls-3"]);
const STORAGE_KEY = "unidesk:v2.6:state";

export interface UiCopilotContext {
  route: string;
  selectedClassId?: string;
  selectedStudentId?: string;
  activeTemplateId?: string;
  activeProblemId?: string;
}

export interface CloudSyncState {
  status: "local" | "loading" | "synced" | "saving" | "migration_needed" | "error";
  lastSavedAt?: string;
  bridgeOnline: boolean;
  bridgeHostname?: string | null;
  bridgeVersion?: string | null;
  bridgeLastSeenAt?: string | null;
}

interface UnideskContextValue {
  state: UnideskState;
  hydrated: boolean;
  cloudSync: CloudSyncState;
  regenerateDeviceToken: () => Promise<string | null>;
  copilotOpen: boolean;
  setCopilotOpen: React.Dispatch<React.SetStateAction<boolean>>;
  copilotBusy: boolean;
  pushCopilotGuideOnce: (guideId: string, content: string) => void;
  uiContext: UiCopilotContext;
  setUiContext: React.Dispatch<React.SetStateAction<UiCopilotContext>>;
  sendCopilotPrompt: (
    prompt: string,
    attachment?: { base64?: string; extractedText?: string; mimeType: string; name: string }
  ) => Promise<void>;
  dispatchAiAction: (action: AiActionPayload, forceAuto?: boolean) => AiActionLogEntry;
  commitPendingAction: (logId: string) => void;
  rejectPendingAction: (logId: string) => void;
  revertAction: (logId: string) => void;
  // Direct UI mutations (also fast & synced)
  upsertDailyDirect: (studentId: string, patch: Partial<DailyLearningRecord>) => void;
  addStudentDirect: (student: Omit<StudentRecord, "id">) => void;
  addClassDirect: (name: string, scheduleDays?: number[]) => void;
  bulkImportRosterDirect: (
    items: Array<{
      className: string;
      name: string;
      grade: string;
      schoolName?: string;
      parentKakaoName?: string;
      parentPhone?: string;
      aiMemo?: string;
    }>
  ) => { addedClasses: number; addedStudents: number; skippedDuplicates: number };
  saveTemplateDirect: (template: UniversalTemplate) => void;
  deleteTemplateDirect: (templateId: string) => void;
  updateDocumentDirect: (doc: DocumentInstance) => void;
  addProblemsDirect: (items: Omit<MathProblemItem, "id" | "createdAt">[]) => MathProblemItem[];
  updateProblemDirect: (id: string, patch: Partial<MathProblemItem>) => void;
  deleteProblemDirect: (id: string) => void;
  updateExamStyleDirect: (patch: Partial<ExamPaperStyle>) => void;
  addKakaoJobsDirect: (jobs: Omit<KakaoJob, "id" | "createdAt">[]) => void;
  updateKakaoJobDirect: (id: string, patch: Partial<KakaoJob>) => void;
  dispatchApprovedKakaoJobs: (jobIds?: string[]) => Promise<{ sent: number; queued: number; mode: string }>;
  updateSettingsDirect: (patch: Partial<AcademySettings>) => void;
  addMemoDirect: (memo: Omit<WorkspaceMemo, "id" | "createdAt" | "updatedAt">) => void;
  updateMemoDirect: (id: string, patch: Partial<Omit<WorkspaceMemo, "id" | "createdAt">>) => void;
  toggleMemoDirect: (id: string) => void;
  deleteMemoDirect: (id: string) => void;
  resetDemoData: () => void;
}

const UnideskContext = createContext<UnideskContextValue | null>(null);

function resolvePermissionTier(
  action: AiActionPayload,
  autonomyMode: AcademySettings["autonomyMode"]
): PermissionTier {
  // Tier 3: destructive deletes or actual external Kakao dispatch always require explicit approval
  if (
    action.type === "delete_class" ||
    action.type === "delete_student" ||
    action.type === "request_kakao_dispatch"
  ) {
    return 3;
  }
  // Tier 2: batch changes in standard/conservative mode
  if (action.type === "upsert_daily" && (action.studentName === "전체" || action.studentName === "전원")) {
    return autonomyMode === "autonomous" ? 1 : 2;
  }
  if (action.type === "prepare_kakao_batch" && autonomyMode === "conservative") {
    return 2;
  }
  if (autonomyMode === "conservative" && (action.type === "patch_template_dsl" || action.type === "edit_problem")) {
    return 2;
  }
  return 1;
}

function summarizeAction(action: AiActionPayload): string {
  switch (action.type) {
    case "add_class":
      return `새 반 '${action.name}' 생성`;
    case "delete_class":
      return `'${action.name}' 반 삭제 (승인 필요)`;
    case "add_student":
      return `'${action.className}'에 ${action.name}(${action.grade}) 학생 등록`;
    case "update_student":
      return `${action.targetName} 학생 정보 수정`;
    case "delete_student":
      return `${action.name} 학생 삭제 (승인 필요)`;
    case "upsert_daily": {
      const target =
        action.studentName === "전체" || action.studentName === "전원"
          ? `${action.className || "전체 반"} 일괄`
          : `${action.studentName} 학생`;
      const parts = [
        action.attendance ? `출결:${action.attendance}` : "",
        action.homework ? `숙제:${action.homework}` : "",
        action.examName && typeof action.examScore === "number"
          ? `${action.examName} ${action.examScore}점`
          : "",
        action.progressScope ? `진도:${action.progressScope}` : "",
        action.nextHomework ? `다음숙제:${action.nextHomework}` : "",
      ].filter(Boolean);
      return `${target} 수업 기록 반영 (${parts.join(" · ") || "업데이트"})`;
    }
    case "create_template":
      return `새 AI 템플릿 '${action.template.name}' 생성`;
    case "patch_template_dsl":
      if (action.patch.upsertSection) {
        return `템플릿에 '${action.patch.upsertSection.title}' 그래프/블록 반영`;
      }
      if (action.patch.removeSectionId) {
        return `템플릿에서 선택 섹션 제거`;
      }
      return `템플릿 디자인/구성 실시간 패치`;
    case "update_document_fields":
      return `${action.studentName || "현재 문서"} 양식·코멘트 수정`;
    case "generate_problems":
      return `AI 쌍둥이·변형 문제 ${action.problems.length}문항 출제 및 검산 완료`;
    case "edit_problem":
      return `문항 내용·해설 편집 반영`;
    case "patch_exam_style":
      return `시험지 조판 스타일 업데이트`;
    case "prepare_kakao_batch":
      return `${action.targetClassName || "선택 학생"} 카카오톡 발송 초안 큐 생성`;
    case "request_kakao_dispatch":
      return `카카오톡 실제 일괄 발송 실행 (최종 승인 필요)`;
    case "add_memo":
      return `달력 메모 추가${action.dueDate ? ` (${action.dueDate})` : ""}: '${action.title}'`;
    case "toggle_memo":
      return `메모 상태 변경${action.titleKeyword ? `: '${action.titleKeyword}'` : ""}`;
    case "bulk_import_roster":
      return `반·학생 명단 ${action.students.length}명 일괄 등록`;
    case "update_academy_blocks": {
      if (action.presetId) {
        const preset = ACADEMY_PRESETS.find(p => p.id === action.presetId);
        return `학원 학습 블록 프리셋 '${preset?.name || action.presetId}' 적용`;
      }
      if (action.addCustomBlock?.label) {
        return `커스텀 학습 블록 '${action.addCustomBlock.label}' 추가`;
      }
      return `학원 공통 학습 블록 구성 업데이트`;
    }
  }
}

function applyActionToState(prev: UnideskState, action: AiActionPayload): UnideskState {
  const today = todayIso();

  switch (action.type) {
    case "add_class": {
      if (prev.classes.some(c => c.name.trim() === action.name.trim())) return prev;
      return {
        ...prev,
        classes: [
          ...prev.classes,
          {
            id: `cls-${crypto.randomUUID().slice(0, 8)}`,
            name: action.name.trim(),
            scheduleDays: action.scheduleDays ?? [1, 3, 5],
            notes: "",
          },
        ],
      };
    }
    case "delete_class": {
      const target = prev.classes.find(
        c => c.id === action.classId || c.name.includes(action.name)
      );
      if (!target) return prev;
      return {
        ...prev,
        classes: prev.classes.filter(c => c.id !== target.id),
        students: prev.students.filter(s => s.classId !== target.id),
      };
    }
    case "add_student": {
      let cls = prev.classes.find(c => c.name.includes(action.className)) ?? prev.classes[0];
      let classes = prev.classes;
      if (!cls) {
        cls = { id: `cls-${crypto.randomUUID().slice(0, 8)}`, name: action.className || "기본반", scheduleDays: [1, 3, 5], notes: "" };
        classes = [...classes, cls];
      }
      const newStu: StudentRecord = {
        id: `stu-${crypto.randomUUID().slice(0, 8)}`,
        classId: cls.id,
        name: action.name.trim(),
        grade: action.grade || "고1",
        schoolName: action.schoolName || "",
        parentKakaoName: action.parentKakaoName || `${action.name.trim()} 어머님`,
        parentPhone: "",
        tags: [],
        aiMemo: "",
      };
      return { ...prev, classes, students: [...prev.students, newStu] };
    }
    case "update_student": {
      return {
        ...prev,
        students: prev.students.map(s =>
          s.name.includes(action.targetName)
            ? {
                ...s,
                name: action.newName ?? s.name,
                grade: action.newGrade ?? s.grade,
                parentKakaoName: action.parentKakaoName ?? s.parentKakaoName,
                aiMemo: action.aiMemo ?? s.aiMemo,
              }
            : s
        ),
      };
    }
    case "delete_student": {
      return {
        ...prev,
        students: prev.students.filter(s => !s.name.includes(action.name)),
      };
    }
    case "upsert_daily": {
      const date = action.date || today;
      const classById = new Map(prev.classes.map(c => [c.id, c.name]));
      const targets = prev.students.filter(s => {
        const cName = classById.get(s.classId) || "";
        if (action.studentName === "전체" || action.studentName === "전원") {
          return action.className ? cName.includes(action.className) : true;
        }
        return s.name.includes(action.studentName);
      });
      if (!targets.length) return prev;

      const nextRecords = [...prev.dailyRecords];
      for (const stu of targets) {
        const idx = nextRecords.findIndex(r => r.studentId === stu.id && r.date === date);
        const existing = idx >= 0 ? nextRecords[idx] : null;
        const exams = [...(existing?.exams ?? [])];
        if (action.examName && typeof action.examScore === "number") {
          exams.push({
            id: `ex-${crypto.randomUUID().slice(0, 6)}`,
            name: action.examName,
            score: action.examScore,
            maxScore: action.examMaxScore ?? 100,
          });
        }
        const totalWrong = action.totalWrong ?? existing?.totalWrong ?? 0;
        const correctedCount =
          action.wrongCompleted === true
            ? totalWrong
            : action.correctedCount ?? existing?.correctedCount ?? 0;

        const merged: DailyLearningRecord = {
          id: existing?.id ?? `rec-${crypto.randomUUID().slice(0, 8)}`,
          studentId: stu.id,
          date,
          attendance: action.attendance ?? existing?.attendance ?? "출석",
          homework: action.homework ?? existing?.homework ?? "O",
          totalWrong,
          correctedCount: Math.min(totalWrong, correctedCount),
          wrongCompleted:
            action.wrongCompleted ?? (totalWrong > 0 ? correctedCount >= totalWrong : existing?.wrongCompleted ?? false),
          wrongUnits: action.wrongUnits ?? existing?.wrongUnits ?? [],
          exams,
          bookTitle: action.bookTitle ?? existing?.bookTitle ?? "쎈 수학",
          progressScope: action.progressScope ?? existing?.progressScope ?? "",
          nextHomework: action.nextHomework ?? existing?.nextHomework ?? "",
          completedPage: action.completedPage ?? existing?.completedPage ?? 0,
          totalPages: existing?.totalPages ?? 180,
          memo: action.memo ?? existing?.memo ?? "",
          attitude: action.attitude ?? existing?.attitude ?? "",
          vocabStatus: action.vocabStatus ?? existing?.vocabStatus ?? "",
          customBlockValues: {
            ...(existing?.customBlockValues || {}),
            ...(action.customBlockValues || {}),
          },
        };
        if (idx >= 0) nextRecords[idx] = merged;
        else nextRecords.unshift(merged);
      }
      return { ...prev, dailyRecords: nextRecords };
    }
    case "create_template": {
      return {
        ...prev,
        templates: [action.template, ...prev.templates.filter(t => t.id !== action.template.id)],
      };
    }
    case "patch_template_dsl": {
      const targetId = action.templateId || prev.templates[0]?.id;
      return {
        ...prev,
        templates: prev.templates.map(tpl => {
          if (tpl.id !== targetId) return tpl;
          const p = action.patch;
          let sections = tpl.dsl.sections ? [...tpl.dsl.sections] : undefined;
          if (sections && p.toggleSectionId) {
            sections = sections.map(s => (s.id === p.toggleSectionId ? { ...s, visible: !s.visible } : s));
          }
          if (sections && p.removeSectionId) {
            sections = sections.filter(s => s.id !== p.removeSectionId);
          }
          if (p.upsertSection) {
            const incoming = p.upsertSection;
            const list = sections ? [...sections] : [];
            const matchIdx = list.findIndex(
              s =>
                s.id === incoming.id ||
                (incoming.type === "data_chart" &&
                  s.type === "data_chart" &&
                  s.dataQuery?.source === incoming.dataQuery?.source)
            );
            if (matchIdx >= 0) {
              list[matchIdx] = { ...list[matchIdx], ...incoming, visible: true };
            } else if (p.insertPosition === "top") {
              const afterHero = list.findIndex(s => s.type === "hero_header");
              list.splice(afterHero >= 0 ? afterHero + 1 : 0, 0, incoming);
            } else {
              const beforeFeedback = list.findIndex(
                s => s.type === "feedback_box" || s.type === "footer_notice"
              );
              list.splice(beforeFeedback >= 0 ? beforeFeedback : list.length, 0, incoming);
            }
            sections = list;
          }
          if (sections && p.moveSection) {
            const i = sections.findIndex(s => s.id === p.moveSection!.sectionId);
            const j = p.moveSection.direction === "up" ? i - 1 : i + 1;
            if (i >= 0 && j >= 0 && j < sections.length) {
              const tmp = sections[i];
              sections[i] = sections[j];
              sections[j] = tmp;
            }
          }
          let layers = tpl.dsl.layers ? [...tpl.dsl.layers] : undefined;
          if (layers && p.updateLayer) {
            layers = layers.map(l =>
              l.id === p.updateLayer!.layerId
                ? {
                    ...l,
                    content: p.updateLayer!.content ?? l.content,
                    style: {
                      ...l.style,
                      color: p.updateLayer!.color ?? l.style?.color,
                      fontSize: p.updateLayer!.fontSize ?? l.style?.fontSize,
                    },
                  }
                : l
            );
          }
          const customFields = p.addCustomField
            ? [...tpl.dsl.customFields.filter(f => f.key !== p.addCustomField!.key), p.addCustomField]
            : tpl.dsl.customFields;

          return {
            ...tpl,
            name: p.name ?? tpl.name,
            updatedAt: today,
            dsl: {
              ...tpl.dsl,
              canvas: {
                ...tpl.dsl.canvas,
                backgroundColor: p.backgroundColor ?? tpl.dsl.canvas.backgroundColor,
                backgroundGradient: p.backgroundGradient ?? tpl.dsl.canvas.backgroundGradient,
              },
              theme: {
                ...tpl.dsl.theme,
                primaryColor: p.primaryColor ?? tpl.dsl.theme.primaryColor,
                accentColor: p.accentColor ?? tpl.dsl.theme.accentColor,
              },
              branding: {
                ...tpl.dsl.branding,
                badgeText: p.badgeText ?? tpl.dsl.branding.badgeText,
                titleTemplate: p.titleTemplate ?? tpl.dsl.branding.titleTemplate,
                subtitleTemplate: p.subtitleTemplate ?? tpl.dsl.branding.subtitleTemplate,
                footerText: p.footerText ?? tpl.dsl.branding.footerText,
              },
              customFields,
              sections,
              layers,
            },
          };
        }),
      };
    }
    case "update_document_fields": {
      const targetStu = action.studentName
        ? prev.students.find(s => s.name.includes(action.studentName!))
        : undefined;
      const existing =
        prev.documents.find(d => (targetStu ? d.studentId === targetStu.id : true)) ?? prev.documents[0];
      if (!existing) return prev;
      return {
        ...prev,
        documents: prev.documents.map(d =>
          d.id === existing.id
            ? {
                ...d,
                customValues: { ...d.customValues, ...(action.customValues ?? {}) },
                aiFeedback: action.aiFeedback ?? d.aiFeedback,
                updatedAt: today,
              }
            : d
        ),
      };
    }
    case "generate_problems": {
      const created: MathProblemItem[] = action.problems.map(p => ({
        ...p,
        id: `prob-${crypto.randomUUID().slice(0, 8)}`,
        createdAt: today,
      }));
      return { ...prev, problems: [...created, ...prev.problems] };
    }
    case "edit_problem": {
      return {
        ...prev,
        problems: prev.problems.map((p, i) => {
          const match = action.problemId
            ? p.id === action.problemId
            : typeof action.problemIndex === "number"
              ? i === action.problemIndex
              : i === 0;
          return match ? { ...p, ...action.patch } : p;
        }),
      };
    }
    case "patch_exam_style": {
      return { ...prev, examPaperStyle: { ...prev.examPaperStyle, ...action.style } };
    }
    case "prepare_kakao_batch": {
      const classById = new Map(prev.classes.map(c => [c.id, c.name]));
      const tpl = prev.templates.find(t => t.id === action.templateId) ?? prev.templates[0];
      const targets = prev.students.filter(s => {
        if (action.targetStudentNames?.length) {
          return action.targetStudentNames.some(n => s.name.includes(n));
        }
        if (action.targetClassName && action.targetClassName !== "전체") {
          return (classById.get(s.classId) || "").includes(action.targetClassName);
        }
        return true;
      });
      const batchId = `batch-${crypto.randomUUID().slice(0, 8)}`;
      const newJobs: KakaoJob[] = targets.map(stu => ({
        id: `kk-${crypto.randomUUID().slice(0, 8)}`,
        batchId,
        studentId: stu.id,
        studentName: stu.name,
        recipientName: stu.parentKakaoName || `${stu.name} 어머님`,
        templateName: tpl?.name || "학습 리포트",
        messageText: action.messageTemplate.replaceAll("{{student.name}}", stu.name),
        status: "draft",
        createdAt: today,
      }));
      return { ...prev, kakaoJobs: [...newJobs, ...prev.kakaoJobs] };
    }
    case "request_kakao_dispatch": {
      const nowTime = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      return {
        ...prev,
        kakaoJobs: prev.kakaoJobs.map(j => {
          const targeted = action.jobIds?.length ? action.jobIds.includes(j.id) : j.status === "draft" || j.status === "approved";
          return targeted ? { ...j, status: "sent", sentAt: `${today} ${nowTime}` } : j;
        }),
      };
    }
    case "add_memo": {
      const nowIso = new Date().toISOString();
      const memo: WorkspaceMemo = {
        id: `memo-${crypto.randomUUID().slice(0, 8)}`,
        category: action.category || "todo",
        title: action.title.trim(),
        content: (action.content || "").trim(),
        dueDate: action.dueDate || today,
        done: false,
        pinned: Boolean(action.pinned),
        authorName: "AI 코파일럿",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return { ...prev, memos: [memo, ...(prev.memos || [])] };
    }
    case "toggle_memo": {
      const nowIso = new Date().toISOString();
      const kw = (action.titleKeyword || "").trim().toLowerCase();
      return {
        ...prev,
        memos: (prev.memos || []).map(m => {
          const matched = action.memoId
            ? m.id === action.memoId
            : kw
              ? m.title.toLowerCase().includes(kw) || m.content.toLowerCase().includes(kw)
              : false;
          if (!matched) return m;
          return {
            ...m,
            done: typeof action.done === "boolean" ? action.done : !m.done,
            updatedAt: nowIso,
          };
        }),
      };
    }
    case "bulk_import_roster": {
      const normalizeKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();
      const nextClasses = [...prev.classes];
      const classByKey = new Map(nextClasses.map(c => [normalizeKey(c.name), c]));
      const existingStudentKeys = new Set(
        prev.students.map(s => `${s.classId}::${normalizeKey(s.name)}`)
      );
      const addedStudents: StudentRecord[] = [];
      for (const raw of action.students || []) {
        const cleanName = (raw.name || "").trim();
        if (!cleanName) continue;
        const cleanClassName = (raw.className || "").trim() || nextClasses[0]?.name || "신규 반";
        const classKey = normalizeKey(cleanClassName);
        let cls = classByKey.get(classKey);
        if (!cls) {
          cls = {
            id: `cls-${crypto.randomUUID().slice(0, 8)}`,
            name: cleanClassName,
            scheduleDays: [1, 3, 5],
            notes: "AI 코파일럿 파일 등록",
          };
          nextClasses.push(cls);
          classByKey.set(classKey, cls);
        }
        const stuKey = `${cls.id}::${normalizeKey(cleanName)}`;
        if (existingStudentKeys.has(stuKey)) continue;
        existingStudentKeys.add(stuKey);
        addedStudents.push({
          id: `stu-${crypto.randomUUID().slice(0, 8)}`,
          classId: cls.id,
          name: cleanName,
          grade: (raw.grade || "고1").trim(),
          schoolName: (raw.schoolName || "").trim(),
          parentKakaoName: (raw.parentKakaoName || "").trim() || `${cleanName} 어머님`,
          parentPhone: (raw.parentPhone || "").trim(),
          tags: [],
          aiMemo: (raw.aiMemo || "").trim(),
        });
      }
      return {
        ...prev,
        classes: nextClasses,
        students: [...prev.students, ...addedStudents],
      };
    }
    case "update_academy_blocks": {
      const current = normalizeBlockConfig(prev.settings.blockConfig);
      let nextConfig = action.presetId
        ? {
            ...getDefaultBlockConfig(action.presetId),
            customBlocks: current.customBlocks,
          }
        : {
            ...current,
            presetId: "custom" as const,
            blocks: current.blocks.map(b => ({ ...b })),
            customBlocks: current.customBlocks.map(c => ({ ...c })),
          };

      if (action.enableBlocks?.length) {
        const set = new Set(action.enableBlocks);
        nextConfig = {
          ...nextConfig,
          presetId: action.presetId ? nextConfig.presetId : "custom",
          blocks: nextConfig.blocks.map(b =>
            set.has(b.id) ? { ...b, enabled: true, showInReport: true } : b
          ),
        };
      }
      if (action.disableBlocks?.length) {
        const set = new Set(action.disableBlocks);
        nextConfig = {
          ...nextConfig,
          presetId: action.presetId ? nextConfig.presetId : "custom",
          blocks: nextConfig.blocks.map(b =>
            set.has(b.id) ? { ...b, enabled: false, showInReport: false } : b
          ),
        };
      }
      if (action.reportHideBlocks?.length) {
        const set = new Set(action.reportHideBlocks);
        nextConfig = {
          ...nextConfig,
          blocks: nextConfig.blocks.map(b => (set.has(b.id) ? { ...b, showInReport: false } : b)),
        };
      }
      if (action.reportShowBlocks?.length) {
        const set = new Set(action.reportShowBlocks);
        nextConfig = {
          ...nextConfig,
          blocks: nextConfig.blocks.map(b =>
            set.has(b.id) ? { ...b, enabled: true, showInReport: true } : b
          ),
        };
      }
      if (action.addCustomBlock?.label?.trim() && nextConfig.customBlocks.length < 3) {
        const label = action.addCustomBlock.label.trim();
        if (!nextConfig.customBlocks.some(c => c.label === label)) {
          nextConfig = {
            ...nextConfig,
            presetId: "custom",
            customBlocks: [
              ...nextConfig.customBlocks,
              {
                id: `cb-${crypto.randomUUID().slice(0, 6)}`,
                label,
                type: action.addCustomBlock.type || "text",
                unit: action.addCustomBlock.unit?.trim() || undefined,
                enabled: true,
                showInReport: action.addCustomBlock.showInReport !== false,
              },
            ],
          };
        }
      }

      return {
        ...prev,
        settings: {
          ...prev.settings,
          blockConfig: nextConfig,
        },
      };
    }
  }
}

export function UnideskStoreProvider({ children }: { children: React.ReactNode }) {
  const { authMode, user } = useAuth();
  const [state, setState] = useState<UnideskState>(() => createInitialSeedState());
  const [hydrated, setHydrated] = useState(false);
  const [cloudSync, setCloudSync] = useState<CloudSyncState>({
    status: authMode === "supabase" ? "loading" : "local",
    bridgeOnline: false,
  });
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [uiContext, setUiContext] = useState<UiCopilotContext>({ route: "/desk" });

  // Undo snapshot store (in-memory for current session)
  const undoSnapshotsRef = useRef<Map<string, UnideskState>>(new Map());
  const stateRef = useRef<UnideskState>(state);
  stateRef.current = state;

  // Cloud sync refs to prevent echo loops
  const cloudReadyRef = useRef(false);
  const suppressCloudPushRef = useRef(false);
  const lastPushedAtRef = useRef<string>("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UnideskState;
        if (parsed && Array.isArray(parsed.classes) && Array.isArray(parsed.templates)) {
          setState({
            ...parsed,
            memos: Array.isArray(parsed.memos) ? parsed.memos : [],
            templates: parsed.templates.map(t => ({
              ...t,
              syncWithAcademyBlocks:
                typeof t.syncWithAcademyBlocks === "boolean"
                  ? t.syncWithAcademyBlocks
                  : t.category === "student_report",
            })),
            settings: {
              ...parsed.settings,
              accentColorId: parsed.settings?.accentColorId ?? DEFAULT_ACCENT_ID,
              blockConfig: normalizeBlockConfig(parsed.settings?.blockConfig),
            },
          });
        }
      } else {
        // Migrate saved settings, memos, and user-added data from legacy cache without carrying over untouched demo classes
        for (const legacyKey of LEGACY_STORAGE_KEYS) {
          const legacyRaw = localStorage.getItem(legacyKey);
          if (!legacyRaw) continue;
          const legacy = JSON.parse(legacyRaw) as Partial<UnideskState>;
          const hasUserStudents =
            legacyKey === "unidesk:v2.5:state" &&
            Array.isArray(legacy.students) &&
            legacy.students.length > 0;
          const preservedClasses = Array.isArray(legacy.classes)
            ? hasUserStudents
              ? legacy.classes
              : legacy.classes.filter(c => !SEED_CLASS_IDS.has(c.id))
            : [];

          setState(prev => ({
            ...prev,
            classes: preservedClasses,
            students: hasUserStudents && Array.isArray(legacy.students) ? legacy.students : [],
            dailyRecords:
              hasUserStudents && Array.isArray(legacy.dailyRecords) ? legacy.dailyRecords : [],
            kakaoJobs: hasUserStudents && Array.isArray(legacy.kakaoJobs) ? legacy.kakaoJobs : [],
            memos: Array.isArray(legacy.memos) ? legacy.memos : prev.memos,
            settings: legacy?.settings
              ? {
                  ...prev.settings,
                  ...legacy.settings,
                  accentColorId: legacy.settings.accentColorId ?? DEFAULT_ACCENT_ID,
                  blockConfig: normalizeBlockConfig(legacy.settings.blockConfig),
                }
              : prev.settings,
          }));
          break;
        }
      }
    } catch {
      // ignore corrupted cache
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    applyAccentPreset(state.settings.accentColorId ?? DEFAULT_ACCENT_ID);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota error
    }
  }, [state, hydrated]);

  // ---------- Supabase Cloud Sync (Load + Realtime Subscription) ----------
  useEffect(() => {
    if (!hydrated) return;
    const supabase = getSupabaseBrowserClient();
    if (authMode !== "supabase" || !supabase || !user?.id) {
      cloudReadyRef.current = false;
      setCloudSync({ status: "local", bridgeOnline: false });
      return;
    }

    let alive = true;
    const ownerId = user.id;

    const computeBridgeOnline = (lastSeen?: string | null) => {
      if (!lastSeen) return false;
      const age = Date.now() - new Date(lastSeen).getTime();
      return age >= 0 && age <= 45_000;
    };

    const mapDbJobToLocal = (row: Record<string, unknown>): KakaoJob => ({
      id: String(row.id || ""),
      batchId: String(row.batch_id || ""),
      studentId: row.student_id ? String(row.student_id) : undefined,
      studentName: String(row.student_name || ""),
      recipientName: String(row.recipient_name || ""),
      templateName: String(row.template_name || ""),
      messageText: String(row.message_text || ""),
      attachmentPreviewUrl: row.attachment_data_url ? String(row.attachment_data_url) : undefined,
      status: (row.status as KakaoJob["status"]) || "approved",
      errorMessage: row.error_message ? String(row.error_message) : undefined,
      sentAt: row.sent_at
        ? new Date(String(row.sent_at)).toLocaleString("ko-KR", {
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })
        : undefined,
      createdAt: String(row.created_at || todayIso()).slice(0, 10),
    });

    async function bootstrapCloud() {
      if (!supabase) return;
      setCloudSync(prev => ({ ...prev, status: "loading" }));

      const { data: ws, error: wsErr } = await supabase
        .from("unidesk_workspaces")
        .select("state, device_token, bridge_last_seen_at, bridge_hostname, bridge_version, updated_at")
        .eq("owner_id", ownerId)
        .maybeSingle();

      if (!alive) return;

      if (wsErr) {
        const missingTable =
          wsErr.code === "42P01" || /does not exist|schema cache/i.test(wsErr.message || "");
        cloudReadyRef.current = false;
        setCloudSync({
          status: missingTable ? "migration_needed" : "error",
          bridgeOnline: false,
        });
        return;
      }

      const { data: dbJobs } = await supabase
        .from("unidesk_kakao_jobs")
        .select("*")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: false })
        .limit(80);

      if (!alive) return;

      if (ws && ws.state && typeof ws.state === "object" && Array.isArray((ws.state as Partial<UnideskState>).templates)) {
        const remote = ws.state as Partial<UnideskState>;
        const cloudJobs = Array.isArray(dbJobs)
          ? dbJobs.map(r => mapDbJobToLocal(r as Record<string, unknown>))
          : [];
        const cloudJobIds = new Set(cloudJobs.map(j => j.id));
        const draftLocalOnly = (remote.kakaoJobs || []).filter(
          j => j.status === "draft" && !cloudJobIds.has(j.id)
        );

        suppressCloudPushRef.current = true;
        setState(prev => ({
          ...prev,
          ...remote,
          classes: Array.isArray(remote.classes) ? remote.classes : prev.classes,
          students: Array.isArray(remote.students) ? remote.students : prev.students,
          dailyRecords: Array.isArray(remote.dailyRecords) ? remote.dailyRecords : prev.dailyRecords,
          templates: Array.isArray(remote.templates)
            ? remote.templates.map(t => ({
                ...t,
                syncWithAcademyBlocks:
                  typeof t.syncWithAcademyBlocks === "boolean"
                    ? t.syncWithAcademyBlocks
                    : t.category === "student_report",
              }))
            : prev.templates,
          memos: Array.isArray(remote.memos) ? remote.memos : prev.memos,
          kakaoJobs: [...cloudJobs, ...draftLocalOnly],
          settings: {
            ...prev.settings,
            ...(remote.settings || {}),
            accentColorId: remote.settings?.accentColorId ?? prev.settings.accentColorId ?? DEFAULT_ACCENT_ID,
            blockConfig: normalizeBlockConfig(remote.settings?.blockConfig ?? prev.settings.blockConfig),
            kakaoDeviceToken: ws.device_token || prev.settings.kakaoDeviceToken,
            kakaoBridgeConnected: computeBridgeOnline(ws.bridge_last_seen_at),
          },
        }));
        cloudReadyRef.current = true;
        setCloudSync({
          status: "synced",
          lastSavedAt: ws.updated_at || new Date().toISOString(),
          bridgeOnline: computeBridgeOnline(ws.bridge_last_seen_at),
          bridgeHostname: ws.bridge_hostname,
          bridgeVersion: ws.bridge_version,
          bridgeLastSeenAt: ws.bridge_last_seen_at,
        });
      } else {
        // First time cloud user — initialize row from current local state
        const snapshot = stateRef.current;
        const nowIso = new Date().toISOString();
        lastPushedAtRef.current = nowIso;
        const { data: inserted, error: insErr } = await supabase
          .from("unidesk_workspaces")
          .upsert(
            {
              owner_id: ownerId,
              academy_name: snapshot.settings.academyName,
              state: {
                ...snapshot,
                copilotMessages: snapshot.copilotMessages.slice(-40),
              },
              updated_at: nowIso,
            },
            { onConflict: "owner_id" }
          )
          .select("device_token, updated_at")
          .single();

        if (!alive) return;
        if (!insErr && inserted) {
          suppressCloudPushRef.current = true;
          setState(prev => ({
            ...prev,
            settings: {
              ...prev.settings,
              kakaoDeviceToken: inserted.device_token || prev.settings.kakaoDeviceToken,
            },
          }));
          cloudReadyRef.current = true;
          setCloudSync({
            status: "synced",
            lastSavedAt: inserted.updated_at || nowIso,
            bridgeOnline: false,
          });
        } else {
          cloudReadyRef.current = false;
          setCloudSync({ status: "error", bridgeOnline: false });
        }
      }
    }

    void bootstrapCloud();

    // Realtime channel for multi-device sync + live Kakao Auto-Sender status updates
    const channel = supabase
      .channel(`unidesk-sync-${ownerId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "unidesk_workspaces",
          filter: `owner_id=eq.${ownerId}`,
        },
        payload => {
          const row = payload.new as {
            state?: Partial<UnideskState>;
            device_token?: string;
            bridge_last_seen_at?: string | null;
            bridge_hostname?: string | null;
            bridge_version?: string | null;
            updated_at?: string;
          };
          const online = computeBridgeOnline(row.bridge_last_seen_at);
          setCloudSync(prev => ({
            ...prev,
            status: "synced",
            bridgeOnline: online,
            bridgeHostname: row.bridge_hostname ?? prev.bridgeHostname,
            bridgeVersion: row.bridge_version ?? prev.bridgeVersion,
            bridgeLastSeenAt: row.bridge_last_seen_at ?? prev.bridgeLastSeenAt,
          }));

          // Only apply remote state if it came from another browser/device
          if (row.updated_at && row.updated_at !== lastPushedAtRef.current && row.state) {
            const remote = row.state;
            suppressCloudPushRef.current = true;
            setState(prev => ({
              ...prev,
              ...remote,
              kakaoJobs: prev.kakaoJobs, // managed by unidesk_kakao_jobs realtime below
              settings: {
                ...prev.settings,
                ...(remote.settings || {}),
                kakaoDeviceToken: row.device_token || prev.settings.kakaoDeviceToken,
                kakaoBridgeConnected: online,
              },
            }));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "unidesk_kakao_jobs",
          filter: `owner_id=eq.${ownerId}`,
        },
        payload => {
          if (payload.eventType === "DELETE") {
            const oldId = String((payload.old as { id?: string })?.id || "");
            if (!oldId) return;
            suppressCloudPushRef.current = true;
            setState(prev => ({
              ...prev,
              kakaoJobs: prev.kakaoJobs.filter(j => j.id !== oldId),
            }));
            return;
          }
          const mapped = mapDbJobToLocal(payload.new as Record<string, unknown>);
          suppressCloudPushRef.current = true;
          setState(prev => {
            const exists = prev.kakaoJobs.some(j => j.id === mapped.id);
            return {
              ...prev,
              kakaoJobs: exists
                ? prev.kakaoJobs.map(j => (j.id === mapped.id ? { ...j, ...mapped } : j))
                : [mapped, ...prev.kakaoJobs],
            };
          });
        }
      )
      .subscribe();

    // Periodic bridge heartbeat staleness check (every 20s)
    const hbTimer = window.setInterval(() => {
      setCloudSync(prev => ({
        ...prev,
        bridgeOnline: computeBridgeOnline(prev.bridgeLastSeenAt),
      }));
    }, 20_000);

    return () => {
      alive = false;
      window.clearInterval(hbTimer);
      void supabase.removeChannel(channel);
    };
  }, [hydrated, authMode, user?.id]);

  // ---------- Debounced Auto-Save to Supabase Cloud ----------
  useEffect(() => {
    if (!hydrated || !cloudReadyRef.current || authMode !== "supabase" || !user?.id) return;
    if (suppressCloudPushRef.current) {
      suppressCloudPushRef.current = false;
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const ownerId = user.id;
    setCloudSync(prev => (prev.status === "synced" ? { ...prev, status: "saving" } : prev));

    const timer = window.setTimeout(async () => {
      const snapshot = stateRef.current;
      const nowIso = new Date().toISOString();
      lastPushedAtRef.current = nowIso;

      const compactState: UnideskState = {
        ...snapshot,
        copilotMessages: snapshot.copilotMessages.slice(-40),
        actionLogs: snapshot.actionLogs.slice(0, 60),
      };

      const { error } = await supabase
        .from("unidesk_workspaces")
        .update({
          academy_name: snapshot.settings.academyName,
          state: compactState,
          updated_at: nowIso,
        })
        .eq("owner_id", ownerId);

      if (!error) {
        setCloudSync(prev => ({ ...prev, status: "synced", lastSavedAt: nowIso }));
      } else {
        setCloudSync(prev => ({ ...prev, status: "error" }));
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [state, hydrated, authMode, user?.id]);

  const dispatchAiAction = useCallback(
    (action: AiActionPayload, forceAuto = false): AiActionLogEntry => {
      const current = stateRef.current;
      const tier = forceAuto ? 1 : resolvePermissionTier(action, current.settings.autonomyMode);
      const id = `act-${crypto.randomUUID().slice(0, 8)}`;
      const entry: AiActionLogEntry = {
        id,
        toolName: action.type,
        tier,
        status: tier === 1 ? "applied" : "pending_approval",
        summary: summarizeAction(action),
        action,
        createdAt: new Date().toISOString(),
      };

      if (tier === 1) {
        undoSnapshotsRef.current.set(id, current);
        setState(prev => {
          const next = applyActionToState(prev, action);
          return {
            ...next,
            actionLogs: [entry, ...prev.actionLogs].slice(0, 40),
          };
        });
      } else {
        setState(prev => ({
          ...prev,
          actionLogs: [entry, ...prev.actionLogs].slice(0, 40),
        }));
      }

      return entry;
    },
    []
  );

  const commitPendingAction = useCallback((logId: string) => {
    setState(prev => {
      const target = prev.actionLogs.find(l => l.id === logId);
      if (!target || target.status !== "pending_approval") return prev;
      undoSnapshotsRef.current.set(logId, prev);
      const applied = applyActionToState(prev, target.action);
      return {
        ...applied,
        actionLogs: prev.actionLogs.map(l => (l.id === logId ? { ...l, status: "applied" } : l)),
        copilotMessages: prev.copilotMessages.map(m => ({
          ...m,
          actionLogs: m.actionLogs?.map(l => (l.id === logId ? { ...l, status: "applied" } : l)),
        })),
      };
    });
  }, []);

  const rejectPendingAction = useCallback((logId: string) => {
    setState(prev => ({
      ...prev,
      actionLogs: prev.actionLogs.map(l => (l.id === logId ? { ...l, status: "rejected" } : l)),
      copilotMessages: prev.copilotMessages.map(m => ({
        ...m,
        actionLogs: m.actionLogs?.map(l => (l.id === logId ? { ...l, status: "rejected" } : l)),
      })),
    }));
  }, []);

  const revertAction = useCallback((logId: string) => {
    const snap = undoSnapshotsRef.current.get(logId);
    if (!snap) return;
    setState(prev => ({
      ...snap,
      copilotMessages: prev.copilotMessages.map(m => ({
        ...m,
        actionLogs: m.actionLogs?.map(l => (l.id === logId ? { ...l, status: "reverted" } : l)),
      })),
      actionLogs: prev.actionLogs.map(l => (l.id === logId ? { ...l, status: "reverted" } : l)),
    }));
    undoSnapshotsRef.current.delete(logId);
  }, []);

  const sendCopilotPrompt = useCallback(
    async (
      prompt: string,
      attachment?: { base64?: string; extractedText?: string; mimeType: string; name: string }
    ) => {
      const cleanPrompt = prompt.trim();
      if (!cleanPrompt && !attachment) return;

      const userMsg: CopilotMessage = {
        id: `msg-${crypto.randomUUID().slice(0, 8)}`,
        role: "user",
        content: cleanPrompt || `${attachment?.name} 파일을 분석해 주세요.`,
        attachments: attachment ? [{ name: attachment.name, mimeType: attachment.mimeType }] : undefined,
        createdAt: new Date().toISOString(),
      };

      setState(prev => ({
        ...prev,
        copilotMessages: [...prev.copilotMessages, userMsg],
      }));
      setCopilotBusy(true);

      try {
        const snapshot = stateRef.current;
        const res = await authFetch("/api/ai/copilot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: cleanPrompt,
            uiContext,
            attachment,
            snapshot: {
              classes: snapshot.classes,
              students: snapshot.students,
              dailyRecords: snapshot.dailyRecords.slice(0, 40),
              templates: snapshot.templates.map(t => ({
                id: t.id,
                name: t.name,
                category: t.category,
                renderMode: t.dsl.renderMode,
                sections: t.dsl.sections?.map(s => ({ id: s.id, title: s.title })),
                layers: t.dsl.layers?.map(l => ({ id: l.id, content: l.content })),
                customFields: t.dsl.customFields,
              })),
              memos: (snapshot.memos || []).slice(0, 25).map(m => ({
                id: m.id,
                category: m.category,
                title: m.title,
                content: m.content,
                dueDate: m.dueDate,
                done: m.done,
                pinned: m.pinned,
              })),
              settings: {
                academyName: snapshot.settings.academyName,
                aiPersonaPrompt: snapshot.settings.aiPersonaPrompt,
                blockConfig: normalizeBlockConfig(snapshot.settings.blockConfig),
              },
            },
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          actions?: AiActionPayload[];
          modelUsed?: string;
          pointsBalance?: number;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || `요청을 처리할 수 없습니다 (HTTP ${res.status})`);
        }

        const logs: AiActionLogEntry[] = [];
        if (Array.isArray(data.actions)) {
          for (const act of data.actions) {
            logs.push(dispatchAiAction(act));
          }
        }

        const assistantMsg: CopilotMessage = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          role: "assistant",
          content: data.reply || data.error || "요청하신 작업을 처리했습니다.",
          modelUsed: data.modelUsed || snapshot.settings.fastModel,
          actionLogs: logs.length ? logs : undefined,
          createdAt: new Date().toISOString(),
        };

        setState(prev => ({
          ...prev,
          copilotMessages: [...prev.copilotMessages, assistantMsg],
          settings: {
            ...prev.settings,
            aiPointsBalance:
              typeof data.pointsBalance === "number"
                ? data.pointsBalance
                : Math.max(0, prev.settings.aiPointsBalance - (logs.length ? 3 : 1)),
          },
        }));
      } catch (e) {
        const errMsg: CopilotMessage = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          role: "assistant",
          content: `처리 중 오류가 발생했습니다: ${e instanceof Error ? e.message : "네트워크 오류"}`,
          createdAt: new Date().toISOString(),
        };
        setState(prev => ({
          ...prev,
          copilotMessages: [...prev.copilotMessages, errMsg],
        }));
      } finally {
        setCopilotBusy(false);
      }
    },
    [uiContext, dispatchAiAction]
  );

  // Direct UI mutations
  const upsertDailyDirect = useCallback((studentId: string, patch: Partial<DailyLearningRecord>) => {
    const date = patch.date || todayIso();
    setState(prev => {
      const idx = prev.dailyRecords.findIndex(r => r.studentId === studentId && r.date === date);
      const next = [...prev.dailyRecords];
      if (idx >= 0) {
        next[idx] = {
          ...next[idx],
          ...patch,
          customBlockValues: patch.customBlockValues
            ? { ...(next[idx].customBlockValues || {}), ...patch.customBlockValues }
            : next[idx].customBlockValues,
        };
      } else {
        next.unshift({
          id: `rec-${crypto.randomUUID().slice(0, 8)}`,
          studentId,
          date,
          attendance: "",
          homework: "",
          totalWrong: 0,
          correctedCount: 0,
          wrongCompleted: false,
          wrongUnits: [],
          exams: [],
          bookTitle: "쎈 수학",
          progressScope: "",
          nextHomework: "",
          completedPage: 0,
          totalPages: 180,
          memo: "",
          ...patch,
        });
      }
      return { ...prev, dailyRecords: next };
    });
  }, []);

  const addStudentDirect = useCallback((student: Omit<StudentRecord, "id">) => {
    setState(prev => {
      let nextClasses = prev.classes;
      let resolvedClassId = student.classId;
      if (!resolvedClassId || !prev.classes.some(c => c.id === resolvedClassId)) {
        if (prev.classes.length > 0) {
          resolvedClassId = prev.classes[0].id;
        } else {
          const fallbackClass = {
            id: `cls-${crypto.randomUUID().slice(0, 8)}`,
            name: "기본 반",
            scheduleDays: [1, 3, 5],
            notes: "직접 등록",
          };
          nextClasses = [fallbackClass];
          resolvedClassId = fallbackClass.id;
        }
      }
      return {
        ...prev,
        classes: nextClasses,
        students: [
          ...prev.students,
          { ...student, classId: resolvedClassId, id: `stu-${crypto.randomUUID().slice(0, 8)}` },
        ],
      };
    });
  }, []);

  const addClassDirect = useCallback((name: string, scheduleDays = [1, 3, 5]) => {
    setState(prev => ({
      ...prev,
      classes: [
        ...prev.classes,
        { id: `cls-${crypto.randomUUID().slice(0, 8)}`, name: name.trim(), scheduleDays, notes: "" },
      ],
    }));
  }, []);

  const bulkImportRosterDirect = useCallback(
    (
      items: Array<{
        className: string;
        name: string;
        grade: string;
        schoolName?: string;
        parentKakaoName?: string;
        parentPhone?: string;
        aiMemo?: string;
      }>
    ) => {
      const current = stateRef.current;
      const normalizeKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();

      const nextClasses = [...current.classes];
      const classByKey = new Map(nextClasses.map(c => [normalizeKey(c.name), c]));
      const existingStudentKeys = new Set(
        current.students.map(s => `${s.classId}::${normalizeKey(s.name)}`)
      );

      let addedClasses = 0;
      let skippedDuplicates = 0;
      const newStudents: StudentRecord[] = [];

      for (const raw of items) {
        const cleanName = raw.name.trim();
        if (!cleanName) continue;
        const cleanClassName = (raw.className || "").trim() || nextClasses[0]?.name || "신규 반";
        const classKey = normalizeKey(cleanClassName);

        let cls = classByKey.get(classKey);
        if (!cls) {
          cls = {
            id: `cls-${crypto.randomUUID().slice(0, 8)}`,
            name: cleanClassName,
            scheduleDays: [1, 3, 5],
            notes: "파일 일괄 등록으로 생성됨",
          };
          nextClasses.push(cls);
          classByKey.set(classKey, cls);
          addedClasses++;
        }

        const stuKey = `${cls.id}::${normalizeKey(cleanName)}`;
        if (existingStudentKeys.has(stuKey)) {
          skippedDuplicates++;
          continue;
        }
        existingStudentKeys.add(stuKey);

        newStudents.push({
          id: `stu-${crypto.randomUUID().slice(0, 8)}`,
          classId: cls.id,
          name: cleanName,
          grade: (raw.grade || "고1").trim(),
          schoolName: (raw.schoolName || "").trim(),
          parentKakaoName: (raw.parentKakaoName || "").trim() || `${cleanName} 어머님`,
          parentPhone: (raw.parentPhone || "").trim(),
          tags: [],
          aiMemo: (raw.aiMemo || "").trim(),
        });
      }

      if (addedClasses > 0 || newStudents.length > 0) {
        setState(prev => ({
          ...prev,
          classes: nextClasses,
          students: [...prev.students, ...newStudents],
        }));
      }

      return {
        addedClasses,
        addedStudents: newStudents.length,
        skippedDuplicates,
      };
    },
    []
  );

  const saveTemplateDirect = useCallback((template: UniversalTemplate) => {
    setState(prev => ({
      ...prev,
      templates: [template, ...prev.templates.filter(t => t.id !== template.id)],
    }));
  }, []);

  const deleteTemplateDirect = useCallback((templateId: string) => {
    setState(prev => {
      if (prev.templates.length <= 1) return prev;
      return {
        ...prev,
        templates: prev.templates.filter(t => t.id !== templateId),
      };
    });
  }, []);

  const updateDocumentDirect = useCallback((doc: DocumentInstance) => {
    setState(prev => ({
      ...prev,
      documents: [doc, ...prev.documents.filter(d => d.id !== doc.id)],
    }));
  }, []);

  const addProblemsDirect = useCallback((items: Omit<MathProblemItem, "id" | "createdAt">[]) => {
    const today = todayIso();
    const created: MathProblemItem[] = items.map(item => ({
      ...item,
      id: `prob-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: today,
    }));
    setState(prev => ({ ...prev, problems: [...created, ...prev.problems] }));
    return created;
  }, []);

  const updateProblemDirect = useCallback((id: string, patch: Partial<MathProblemItem>) => {
    setState(prev => ({
      ...prev,
      problems: prev.problems.map(p => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }, []);

  const deleteProblemDirect = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      problems: prev.problems.filter(p => p.id !== id),
    }));
  }, []);

  const updateExamStyleDirect = useCallback((patch: Partial<ExamPaperStyle>) => {
    setState(prev => ({
      ...prev,
      examPaperStyle: { ...prev.examPaperStyle, ...patch },
    }));
  }, []);

  const addKakaoJobsDirect = useCallback((jobs: Omit<KakaoJob, "id" | "createdAt">[]) => {
    const today = todayIso();
    const created: KakaoJob[] = jobs.map(j => ({
      ...j,
      id: `kk-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: today,
    }));
    setState(prev => ({ ...prev, kakaoJobs: [...created, ...prev.kakaoJobs] }));
  }, []);

  const updateKakaoJobDirect = useCallback((id: string, patch: Partial<KakaoJob>) => {
    setState(prev => ({
      ...prev,
      kakaoJobs: prev.kakaoJobs.map(j => (j.id === id ? { ...j, ...patch } : j)),
    }));
  }, []);

  const dispatchApprovedKakaoJobs = useCallback(async (jobIds?: string[]) => {
    const snapshot = stateRef.current;
    const targets = snapshot.kakaoJobs.filter(j =>
      jobIds?.length ? jobIds.includes(j.id) : j.status === "draft" || j.status === "approved"
    );
    if (!targets.length) return { sent: 0, queued: 0, mode: snapshot.settings.kakaoBridgeMode };

    let mode = snapshot.settings.kakaoBridgeMode;
    let persistedToCloud = false;
    let directSent = false;

    try {
      const res = await authFetch("/api/kakao/bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "dispatch",
          mode,
          jobs: targets,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        mode?: string;
        persistedToCloud?: boolean;
        status?: string;
      };
      if (json.mode === "queue_pull" || json.mode === "local_push") {
        mode = json.mode;
      }
      persistedToCloud = Boolean(json.persistedToCloud);
      directSent = json.status === "sent";
    } catch {
      // fallback to local status update
    }

    const nowTime = `${todayIso()} ${new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}`;
    const targetIdSet = new Set(targets.map(t => t.id));

    if (persistedToCloud && !directSent) {
      // Cloud Queue Pull mode: mark as approved (waiting for Windows PC Auto-Sender to pick up & mark sent live!)
      setState(prev => ({
        ...prev,
        kakaoJobs: prev.kakaoJobs.map(j =>
          targetIdSet.has(j.id) ? { ...j, status: "approved", errorMessage: undefined } : j
        ),
      }));
      return { sent: 0, queued: targets.length, mode };
    }

    setState(prev => ({
      ...prev,
      kakaoJobs: prev.kakaoJobs.map(j =>
        targetIdSet.has(j.id) ? { ...j, status: "sent", sentAt: nowTime } : j
      ),
    }));
    return { sent: targets.length, queued: 0, mode };
  }, []);

  const regenerateDeviceToken = useCallback(async (): Promise<string | null> => {
    try {
      const res = await authFetch("/api/kakao/bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate_token" }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; deviceToken?: string };
      if (res.ok && json.deviceToken) {
        setState(prev => ({
          ...prev,
          settings: {
            ...prev.settings,
            kakaoDeviceToken: json.deviceToken!,
            kakaoBridgeConnected: false,
          },
        }));
        setCloudSync(prev => ({ ...prev, bridgeOnline: false, bridgeHostname: null }));
        return json.deviceToken;
      }
    } catch {
      // ignore
    }
    return null;
  }, []);

  const updateSettingsDirect = useCallback((patch: Partial<AcademySettings>) => {
    setState(prev => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const addMemoDirect = useCallback(
    (memo: Omit<WorkspaceMemo, "id" | "createdAt" | "updatedAt">) => {
      const nowIso = new Date().toISOString();
      setState(prev => ({
        ...prev,
        memos: [
          {
            ...memo,
            id: `memo-${crypto.randomUUID().slice(0, 8)}`,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...(prev.memos || []),
        ],
      }));
    },
    []
  );

  const updateMemoDirect = useCallback(
    (id: string, patch: Partial<Omit<WorkspaceMemo, "id" | "createdAt">>) => {
      const nowIso = new Date().toISOString();
      setState(prev => ({
        ...prev,
        memos: (prev.memos || []).map(m => (m.id === id ? { ...m, ...patch, updatedAt: nowIso } : m)),
      }));
    },
    []
  );

  const toggleMemoDirect = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setState(prev => ({
      ...prev,
      memos: (prev.memos || []).map(m => (m.id === id ? { ...m, done: !m.done, updatedAt: nowIso } : m)),
    }));
  }, []);

  const deleteMemoDirect = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      memos: (prev.memos || []).filter(m => m.id !== id),
    }));
  }, []);

  const pushCopilotGuideOnce = useCallback((guideId: string, content: string) => {
    setState(prev => {
      if (prev.copilotMessages.some(m => m.id === guideId)) return prev;
      return {
        ...prev,
        copilotMessages: [
          ...prev.copilotMessages,
          {
            id: guideId,
            role: "assistant",
            content,
            createdAt: new Date().toISOString(),
          },
        ],
      };
    });
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = createInitialSeedState();
    undoSnapshotsRef.current.clear();
    setState(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, []);

  return (
    <UnideskContext.Provider
      value={{
        state,
        hydrated,
        cloudSync,
        regenerateDeviceToken,
        copilotOpen,
        setCopilotOpen,
        copilotBusy,
        pushCopilotGuideOnce,
        uiContext,
        setUiContext,
        sendCopilotPrompt,
        dispatchAiAction,
        commitPendingAction,
        rejectPendingAction,
        revertAction,
        upsertDailyDirect,
        addStudentDirect,
        addClassDirect,
        bulkImportRosterDirect,
        saveTemplateDirect,
        deleteTemplateDirect,
        updateDocumentDirect,
        addProblemsDirect,
        updateProblemDirect,
        deleteProblemDirect,
        updateExamStyleDirect,
        addKakaoJobsDirect,
        updateKakaoJobDirect,
        dispatchApprovedKakaoJobs,
        updateSettingsDirect,
        addMemoDirect,
        updateMemoDirect,
        toggleMemoDirect,
        deleteMemoDirect,
        resetDemoData,
      }}
    >
      {children}
    </UnideskContext.Provider>
  );
}

export function useUnidesk() {
  const ctx = useContext(UnideskContext);
  if (!ctx) throw new Error("useUnidesk must be used inside UnideskStoreProvider");
  return ctx;
}
