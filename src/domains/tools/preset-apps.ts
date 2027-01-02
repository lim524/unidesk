import type { CustomAcademyApp } from "@/core/types";

const SEATING_CHART_HTML = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>스마트 자리 배치 스튜디오</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
  html, body {
    height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
    background: #ffffff;
    color: #111111;
    font-size: 12px;
    line-height: 1.45;
  }
  button, input, select, label { touch-action: manipulation; }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-variant-numeric: tabular-nums;
  }
  .mobile-tabs { display: none; }
  .mobile-only { display: none; }
  .app {
    display: grid;
    grid-template-columns: 236px minmax(0, 1fr) 264px;
    height: 100vh;
    height: 100dvh;
    width: 100%;
    overflow: hidden;
    background: #ffffff;
  }
  .app.left-collapsed { grid-template-columns: 38px minmax(0, 1fr) 264px; }
  .app.focus-mode { grid-template-columns: 1fr; }
  .app.focus-mode .left-rail,
  .app.focus-mode .right-rail { display: none; }

  /* Left Roster Rail */
  .left-rail {
    border-right: 1px solid #e8e8e8;
    background: #fafafa;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .rail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 12px 12px 10px;
    border-bottom: 1px solid #e8e8e8;
    background: #ffffff;
  }
  .rail-title {
    font-size: 11px;
    font-weight: 700;
    color: #111;
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    overflow: hidden;
  }
  .dot-accent { display: inline-block; width: 6px; height: 6px; background: #111; flex-shrink: 0; }
  .icon-btn {
    border: 1px solid #e0e0e0;
    background: #fff;
    color: #555;
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    font-size: 11px;
    font-weight: 700;
  }
  .icon-btn:hover { border-color: #111; color: #111; }
  .left-collapsed .rail-body,
  .left-collapsed .rail-foot,
  .left-collapsed .rail-title-text { display: none; }
  .left-collapsed .rail-head { justify-content: center; padding: 10px 4px; }

  .rail-body {
    flex: 1;
    overflow-y: auto;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .class-box {
    border: 1px solid #e8e8e8;
    background: #ffffff;
  }
  .class-box.checked { border-color: #111111; }
  .class-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 8px;
    cursor: pointer;
    user-select: none;
  }
  .class-row:hover { background: #fafafa; }
  .class-left {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1;
  }
  .class-name {
    font-size: 11.5px;
    font-weight: 600;
    color: #111;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .class-right {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    color: #8c8c8c;
    font-size: 10px;
  }
  .expand-btn {
    border: none;
    background: transparent;
    color: #8c8c8c;
    cursor: pointer;
    padding: 2px 4px;
    font-size: 10px;
  }
  .expand-btn:hover { color: #111; }
  .student-sublist {
    border-top: 1px solid #f0f0f0;
    background: #fafafa;
    padding: 6px 8px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 6px;
  }
  .stu-check {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: #333;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
  }
  .stu-check input, .class-left input { accent-color: #111111; cursor: pointer; }
  .rail-foot {
    border-top: 1px solid #e8e8e8;
    background: #ffffff;
    padding: 10px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 11px;
  }

  /* Center Stage */
  .center-stage {
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .stage-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid #e8e8e8;
    padding-bottom: 12px;
  }
  .stage-title-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .stage-title { font-size: 15px; font-weight: 700; letter-spacing: -0.02em; color: #111; }
  .stage-sub { font-size: 11px; color: #757575; }
  .grade-badges { display: flex; flex-wrap: wrap; gap: 5px; }
  .grade-pill {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border: 1px solid #e0e0e0;
    background: #fafafa;
  }
  .stage-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .btn {
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    border: 1px solid #d4d4d4;
    background: #ffffff;
    color: #222222;
    padding: 6px 11px;
    cursor: pointer;
    transition: all 0.14s ease;
    white-space: nowrap;
  }
  .btn:hover { border-color: #111111; color: #111111; }
  .btn-primary {
    background: #111111;
    border-color: #111111;
    color: #ffffff;
    padding: 6px 14px;
  }
  .btn-primary:hover { background: #2563eb; border-color: #2563eb; color: #ffffff; }
  .btn-active { background: #111111; border-color: #111111; color: #ffffff; }
  .btn-sm { padding: 4px 8px; font-size: 10.5px; }

  .toast {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border-left: 2px solid #111111;
    background: #fafafa;
    border-top: 1px solid #e8e8e8;
    border-right: 1px solid #e8e8e8;
    border-bottom: 1px solid #e8e8e8;
    padding: 8px 12px;
    font-size: 11.5px;
    color: #111111;
  }
  .toast.warn { border-left-color: #dc2626; background: #fef2f2; color: #991b1b; }
  .toast-close {
    border: none; background: transparent; color: #8c8c8c; cursor: pointer; font-size: 13px; padding: 0 4px;
  }

  .edit-layout-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border: 1px solid #111111;
    background: #fafafa;
    padding: 9px 12px;
    font-size: 11px;
  }
  .edit-layout-bar input[type="number"] {
    width: 48px;
    border: 1px solid #cccccc;
    padding: 3px 6px;
    font-size: 11px;
    background: #fff;
  }

  .canvas-frame {
    flex: 1;
    min-height: 0;
    border: 1px solid #e8e8e8;
    background: #ffffff;
    padding: 20px 28px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    overflow: auto;
  }
  .seat-grid {
    display: grid;
    gap: 10px 12px;
    width: 100%;
    max-width: 1180px;
    margin: 0 auto;
    flex: 1;
    min-height: 0;
  }
  .app.focus-mode .seat-grid {
    max-width: 1440px;
  }
  .seat-slot {
    min-height: 54px;
    height: 100%;
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 6px 8px;
    user-select: none;
    transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
  }
  .seat-slot.aisle {
    background: transparent;
    border: 1px solid transparent;
    pointer-events: none;
  }
  .seat-grid.editing .seat-slot.aisle {
    pointer-events: auto;
    border: 1px dashed #dcdcdc;
    background: #fafafa;
    color: #c4c4c4;
    cursor: pointer;
    font-size: 10px;
  }
  .seat-grid.editing .seat-slot.aisle:hover {
    border-color: #111111;
    color: #111111;
    background: #f5f5f5;
  }
  .seat-slot.active-seat {
    border: 1px solid #dcdcdc;
    background: #ffffff;
    cursor: pointer;
  }
  .seat-slot.active-seat:hover { border-color: #111111; }
  .seat-slot.occupied {
    border-left-width: 3px;
  }
  .seat-slot.selected {
    outline: 2px solid #111111;
    outline-offset: 1px;
  }
  .seat-slot.locked::after {
    content: "";
    position: absolute;
    inset: 0;
    border: 1px solid #111111;
    pointer-events: none;
  }
  .seat-slot.conflict {
    box-shadow: inset 0 0 0 1.5px #dc2626;
  }
  .seat-slot.shuffling { transform: scale(0.95); opacity: 0.6; }
  .seat-lock {
    position: absolute;
    top: 3px;
    right: 4px;
    border: none;
    background: transparent;
    font-size: 10px;
    color: #b0b0b0;
    cursor: pointer;
    padding: 1px 3px;
    line-height: 1;
  }
  .seat-lock:hover, .seat-slot.locked .seat-lock { color: #111111; }
  .seat-grade {
    font-size: clamp(10px, 0.78vw, 12px);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }
  .seat-name {
    font-size: clamp(13px, 1.15vw, 18px);
    font-weight: 700;
    color: #111111;
    margin-top: 2px;
    word-break: keep-all;
  }
  .app.focus-mode .seat-grade { font-size: clamp(11px, 0.9vw, 14px); }
  .app.focus-mode .seat-name { font-size: clamp(15px, 1.45vw, 24px); }
  .seat-empty-dash {
    font-size: 12px;
    color: #c2c2c2;
  }
  .unassigned-alert {
    width: 100%;
    margin-top: 10px;
    border-left: 2px solid #d97706;
    background: #fffbeb;
    padding: 8px 12px;
    font-size: 11px;
    color: #92400e;
    flex-shrink: 0;
  }

  /* Right Conditions & History Rail */
  .right-rail {
    border-left: 1px solid #e8e8e8;
    background: #fafafa;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
  }
  .panel-box {
    border: 1px solid #e8e8e8;
    background: #ffffff;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .panel-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    border-bottom: 1px solid #f0f0f0;
    padding-bottom: 8px;
  }
  .panel-title {
    font-size: 11px;
    font-weight: 700;
    color: #111111;
    letter-spacing: -0.01em;
  }
  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .toggle-label { font-size: 11.5px; font-weight: 600; color: #111111; }
  .switch {
    position: relative;
    width: 34px;
    height: 18px;
    border: 1px solid #cccccc;
    background: #e8e8e8;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    background: #ffffff;
    transition: transform 0.15s ease;
  }
  .switch.on {
    background: #111111;
    border-color: #111111;
  }
  .switch.on::after { transform: translateX(16px); }

  .sub-control {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-left: 8px;
    border-left: 2px solid #e8e8e8;
  }
  .sub-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 11px;
    color: #666;
  }
  .seg-group { display: inline-flex; border: 1px solid #d4d4d4; }
  .seg-btn {
    border: none;
    background: #fff;
    color: #666;
    font-size: 10.5px;
    font-weight: 600;
    padding: 3px 8px;
    cursor: pointer;
  }
  .seg-btn.active { background: #111111; color: #ffffff; }
  .chip-wrap { display: flex; flex-wrap: wrap; gap: 4px; }
  .filter-chip {
    border: 1px solid #d8d8d8;
    background: #fff;
    color: #666;
    font-size: 10.5px;
    font-weight: 600;
    padding: 3px 8px;
    cursor: pointer;
  }
  .filter-chip.active { background: #111111; border-color: #111111; color: #ffffff; }

  .sep-row { display: flex; gap: 4px; align-items: center; }
  .sep-row select {
    flex: 1;
    min-width: 0;
    border: 1px solid #d4d4d4;
    background: #fff;
    padding: 5px 5px;
    font-size: 11px;
    color: #111;
  }
  .sep-list, .history-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .sep-item, .history-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    border: 1px solid #ececec;
    background: #fafafa;
    padding: 6px 8px;
    font-size: 11px;
  }
  .history-item.current { border-color: #111111; background: #ffffff; }
  .history-date {
    display: flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
    color: #111;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .history-dot { width: 5px; height: 5px; background: #2563eb; flex-shrink: 0; }
  .del-btn {
    border: none; background: transparent; color: #999; cursor: pointer; padding: 2px 4px; font-size: 11px;
  }
  .del-btn:hover { color: #dc2626; }

  .empty-pick-bar {
    width: 100%;
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border: 1px solid #e8e8e8;
    background: #fafafa;
    padding: 9px 12px;
    font-size: 12px;
    color: #555555;
  }

  /* ==================== MOBILE TOUCH ERGONOMICS (<= 980px) ==================== */
  @media (max-width: 980px) {
    body { font-size: 13px; }
    .mobile-only { display: inline-flex; }
    .mobile-tabs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      position: sticky;
      top: 0;
      z-index: 30;
      background: #ffffff;
      border-bottom: 1px solid #e8e8e8;
      width: 100%;
    }
    .mobile-tab-btn {
      min-height: 44px;
      border: none;
      border-bottom: 2px solid transparent;
      background: #ffffff;
      color: #666666;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 8px 6px;
    }
    .mobile-tab-btn.active {
      color: #111111;
      border-bottom-color: #111111;
      background: #fafafa;
    }
    .mobile-tab-badge {
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 5px;
      background: #111111;
      color: #ffffff;
    }
    .mobile-tab-btn:not(.active) .mobile-tab-badge {
      background: #efefef;
      color: #555555;
    }

    .app,
    .app.left-collapsed,
    .app.focus-mode {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      width: 100%;
      overflow: hidden;
    }
    .left-rail,
    .center-stage,
    .right-rail {
      display: none !important;
      flex: 1;
      min-height: 0;
      width: 100%;
      border: none;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
    .app.mob-tab-seats .center-stage { display: flex !important; }
    .app.mob-tab-roster .left-rail { display: flex !important; }
    .app.mob-tab-rules .right-rail { display: flex !important; }

    /* Always show full roster content in mobile roster tab */
    .left-collapsed .rail-body,
    .left-collapsed .rail-foot,
    .left-collapsed .rail-title-text { display: flex; }
    .left-rail .icon-btn { display: none; }
    .rail-head { padding: 12px 14px; }
    .rail-title { font-size: 13px; }
    .rail-body { padding: 10px 12px; gap: 8px; }
    .class-row { min-height: 48px; padding: 10px 12px; }
    .class-left { gap: 10px; }
    .class-name { font-size: 13.5px; }
    .class-right { font-size: 12px; gap: 6px; }
    .class-left input,
    .stu-check input { width: 20px; height: 20px; flex-shrink: 0; }
    .expand-btn {
      min-width: 38px;
      min-height: 38px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      border: 1px solid #ececec;
      background: #fafafa;
    }
    .student-sublist {
      padding: 8px 10px;
      gap: 6px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .stu-check {
      min-height: 40px;
      padding: 6px 8px;
      border: 1px solid #ececec;
      background: #ffffff;
      font-size: 13px;
      gap: 8px;
    }
    .rail-foot {
      padding: 10px 14px;
      padding-bottom: calc(10px + env(safe-area-inset-bottom));
      font-size: 12.5px;
      gap: 8px;
    }

    /* Center Stage Touch Layout */
    .center-stage {
      padding: 12px 12px calc(14px + env(safe-area-inset-bottom));
      gap: 10px;
    }
    .stage-header {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding-bottom: 10px;
    }
    .stage-title { font-size: 15px; }
    .stage-sub { font-size: 11.5px; }
    .grade-pill { font-size: 11px; padding: 3px 8px; }
    #focusBtn { display: none; }
    .stage-actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      width: 100%;
    }
    .stage-actions .btn-primary {
      grid-column: 1 / -1;
      order: -1;
    }
    .btn {
      min-height: 40px;
      padding: 8px 12px;
      font-size: 12.5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .btn-sm {
      min-height: 36px;
      padding: 6px 10px;
      font-size: 12px;
    }
    .edit-layout-bar {
      padding: 10px 12px;
      font-size: 12px;
      gap: 10px;
    }
    .edit-layout-bar input[type="number"] {
      width: 58px;
      min-height: 36px;
      font-size: 16px;
      padding: 4px 8px;
    }
    .canvas-frame {
      padding: 10px;
      align-items: stretch;
      justify-content: flex-start;
      overflow: auto;
      -webkit-overflow-scrolling: touch;
    }
    .seat-grid {
      gap: 5px;
      width: max(100%, calc(var(--vis-cols, 6) * 54px));
      flex: none;
    }
    .seat-slot {
      min-height: 62px;
      padding: 16px 4px 6px;
    }
    .seat-slot.active-seat:active {
      transform: scale(0.96);
    }
    .seat-lock {
      top: 1px;
      right: 1px;
      width: 26px;
      height: 26px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      padding: 0;
    }
    .seat-grade { font-size: 10px; }
    .seat-name { font-size: 12.5px; line-height: 1.2; }
    .toast { font-size: 12px; padding: 10px 12px; }
    .toast-close { min-width: 32px; min-height: 32px; font-size: 16px; }

    /* Right Rules & History Touch Layout */
    .right-rail {
      padding: 12px 12px calc(16px + env(safe-area-inset-bottom));
      gap: 12px;
    }
    .panel-box { padding: 14px; gap: 14px; }
    .panel-title { font-size: 13px; }
    .toggle-row { min-height: 40px; }
    .toggle-label { font-size: 13px; }
    .switch { width: 44px; height: 24px; }
    .switch::after { top: 2px; left: 2px; width: 18px; height: 18px; }
    .switch.on::after { transform: translateX(20px); }
    .sub-row { font-size: 12.5px; }
    .seg-btn { min-height: 36px; padding: 6px 12px; font-size: 12px; }
    .filter-chip { min-height: 36px; padding: 6px 11px; font-size: 12px; }
    .sep-row { flex-wrap: wrap; gap: 6px; }
    .sep-row select {
      min-height: 40px;
      font-size: 16px;
      padding: 6px 8px;
      flex: 1 1 40%;
    }
    .sep-item, .history-item {
      min-height: 44px;
      padding: 8px 10px;
      font-size: 12.5px;
    }
    .del-btn {
      min-width: 34px;
      min-height: 34px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
    }
  }

  @media print {
    .no-print, .mobile-tabs, .left-rail, .right-rail, .toast, .edit-layout-bar, .empty-pick-bar { display: none !important; }
    .app, .app.left-collapsed { display: block !important; height: auto !important; overflow: visible !important; }
    .center-stage { display: block !important; padding: 4px; overflow: visible !important; }
    .canvas-frame { border: none; padding: 8px 0; overflow: visible !important; }
    .seat-grid { width: 100% !important; }
    .seat-slot.active-seat { border-color: #555; }
  }
</style>
</head>
<body>
  <div id="appRoot" class="app mob-tab-seats">
    <!-- MOBILE SECTION TABS (hidden on desktop > 980px) -->
    <div class="mobile-tabs no-print" role="tablist" aria-label="자리배치 섹션">
      <button id="mobTabSeats" type="button" class="mobile-tab-btn active" role="tab" aria-selected="true">
        <span>좌석 배치</span>
      </button>
      <button id="mobTabRoster" type="button" class="mobile-tab-btn" role="tab" aria-selected="false">
        <span>반 · 학생</span>
        <span id="mobRosterBadge" class="mobile-tab-badge mono">0</span>
      </button>
      <button id="mobTabRules" type="button" class="mobile-tab-btn" role="tab" aria-selected="false">
        <span>조건 · 기록</span>
      </button>
    </div>

    <!-- LEFT: MULTI-CLASS & STUDENT ROSTER -->
    <aside class="left-rail no-print">
      <div class="rail-head">
        <div class="rail-title">
          <span class="dot-accent"></span>
          <span class="rail-title-text">반 · 재원생 목록</span>
        </div>
        <button id="collapseLeftBtn" type="button" class="icon-btn" title="목록 접기/열기">&lt;</button>
      </div>
      <div id="classList" class="rail-body"></div>
      <div class="rail-foot">
        <span>선택 <strong id="selectedCountLabel" class="mono">0</strong>명</span>
        <div style="display:flex;gap:4px;">
          <button id="selectAllBtn" type="button" class="btn btn-sm">전체</button>
          <button id="clearSelBtn" type="button" class="btn btn-sm">해제</button>
          <button id="mobGoSeatsBtn" type="button" class="btn btn-sm btn-primary mobile-only">좌석 보기</button>
        </div>
      </div>
    </aside>

    <!-- CENTER: CLASSROOM SEATING CANVAS -->
    <main class="center-stage">
      <div class="stage-header">
        <div class="stage-title-wrap">
          <span class="stage-title">교실 좌석 배치</span>
          <span id="stageSummary" class="stage-sub mono"></span>
          <div id="gradeBadges" class="grade-badges"></div>
        </div>
        <div class="stage-actions no-print">
          <button id="focusBtn" type="button" class="btn">자리 크게 보기</button>
          <button id="editLayoutBtn" type="button" class="btn">자리 구조 편집</button>
          <button id="saveSnapBtn" type="button" class="btn">현재 자리 기억</button>
          <button id="shuffleBtn" type="button" class="btn btn-primary">랜덤 자리 배치</button>
        </div>
      </div>

      <div id="toastBox" class="toast no-print" style="display:none;">
        <span id="toastText"></span>
        <button id="toastCloseBtn" type="button" class="toast-close">×</button>
      </div>

      <div id="editLayoutBar" class="edit-layout-bar no-print" style="display:none;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
          <strong>자리 구조 편집 중</strong>
          <span style="color:#666;">빈 칸을 클릭해 좌석을 추가하거나 기존 좌석을 통로로 비활성화하세요.</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
          <label class="mono">행 <input id="rowsInput" type="number" min="3" max="11" /></label>
          <label class="mono">열 <input id="colsInput" type="number" min="3" max="8" /></label>
          <button id="presetAcademyBtn" type="button" class="btn btn-sm">학원 분단형</button>
          <button id="presetFullGridBtn" type="button" class="btn btn-sm">전체 격자</button>
          <button id="doneEditLayoutBtn" type="button" class="btn btn-sm btn-primary">편집 완료</button>
        </div>
      </div>

      <div class="canvas-frame">
        <div id="emptyPickBar" class="empty-pick-bar no-print" style="display:none;">
          <span>배치할 반 또는 학생을 먼저 선택해 주세요.</span>
          <button id="emptyPickBtn" type="button" class="btn btn-sm btn-primary mobile-only">반 · 학생 선택</button>
        </div>
        <div id="seatGrid" class="seat-grid"></div>
        <div id="unassignedBox" class="unassigned-alert" style="display:none;"></div>
      </div>
    </main>

    <!-- RIGHT: RULES & SNAPSHOT HISTORY -->
    <aside class="right-rail no-print">
      <div class="panel-box">
        <div class="panel-title-row">
          <span class="panel-title">배치 조건</span>
          <span class="mono" style="font-size:9.5px;color:#999;">RULES</span>
        </div>

        <!-- Same Grade Prevention -->
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div class="toggle-row">
            <span class="toggle-label">동일 학년 붙어 앉기 방지</span>
            <button id="sameGradeSwitch" type="button" class="switch on" aria-label="동일 학년 방지"></button>
          </div>
          <div id="sameGradeSub" class="sub-control">
            <div class="sub-row">
              <span>인접 방향</span>
              <div class="seg-group">
                <button id="adj4Btn" type="button" class="seg-btn active">상하좌우</button>
                <button id="adjLrBtn" type="button" class="seg-btn">좌우만</button>
              </div>
            </div>
            <div id="gradeFilterChips" class="chip-wrap"></div>
          </div>
        </div>

        <!-- Avoid Last Saved Seat -->
        <div class="toggle-row" style="border-top:1px solid #f0f0f0;padding-top:10px;">
          <span class="toggle-label">직전 기억된 자리 피하기</span>
          <button id="avoidLastSwitch" type="button" class="switch" aria-label="직전 자리 피하기"></button>
        </div>

        <!-- Specific Student Separation -->
        <div style="border-top:1px solid #f0f0f0;padding-top:10px;display:flex;flex-direction:column;gap:7px;">
          <span class="toggle-label">특정 학생 분리 배치</span>
          <div class="sep-row">
            <select id="sepA"></select>
            <select id="sepB"></select>
            <button id="addSepBtn" type="button" class="btn btn-sm">추가</button>
          </div>
          <div id="sepList" class="sep-list"></div>
        </div>
      </div>

      <!-- Previous Seating History -->
      <div class="panel-box" style="flex:1;">
        <div class="panel-title-row">
          <span class="panel-title">이전 자리 기록</span>
          <button id="quickSaveSnapBtn" type="button" class="btn btn-sm">+ 현재 자리 기억</button>
        </div>
        <div id="historyList" class="history-list"></div>
      </div>
    </aside>
  </div>

<script>
(function() {
  const sdk = window.UNIDESK || { academyName: "UNIDESK", classes: [], students: [], savedState: {}, saveState: function() {} };

  // Rich fallback demo dataset (matches multi-grade academy classes when no students registered yet)
  const DEMO_CLASSES = [
    { id: "demo-c1", name: "중1 정규반(화목반)" },
    { id: "demo-c2", name: "중2 정규반(화목반)" },
    { id: "demo-c3", name: "중3 정규반(화목반)" }
  ];
  const DEMO_STUDENTS = [
    ["민강현","중1","demo-c1"],["송민서","중1","demo-c1"],["김채하","중1","demo-c1"],["강하윤","중1","demo-c1"],
    ["이지은","중1","demo-c1"],["김민수","중1","demo-c1"],["박서윤","중1","demo-c1"],["정시영","중1","demo-c1"],
    ["서준수","중2","demo-c2"],["조현지","중2","demo-c2"],["박시우","중2","demo-c2"],["조우현","중2","demo-c2"],
    ["오서현","중2","demo-c2"],["최시원","중2","demo-c2"],["오주희","중2","demo-c2"],["임하윤","중2","demo-c2"],
    ["이승우","중3","demo-c3"],["박유찬","중3","demo-c3"],["최지요","중3","demo-c3"],["유현호","중3","demo-c3"],
    ["이도윤","중3","demo-c3"],["김나윤","중3","demo-c3"],["남정후","중3","demo-c3"],["황건우","중3","demo-c3"],
    ["이서현","중3","demo-c3"],["박수인","중3","demo-c3"]
  ].map((row, idx) => ({ id: "demo-s-" + idx, name: row[0], grade: row[1], classId: row[2], schoolName: "" }));

  const usingRealData = Array.isArray(sdk.students) && sdk.students.length > 0;
  const allClasses = usingRealData
    ? (sdk.classes && sdk.classes.length ? sdk.classes : [{ id: "__default__", name: "기본 반" }])
    : DEMO_CLASSES;
  const allStudents = usingRealData ? sdk.students : DEMO_STUDENTS;

  // Editorial grade color palette (distinct, clean, readable)
  const GRADE_PALETTES = [
    { match: /중1/, border: "#dc2626", bg: "#fef2f2", text: "#b91c1c" },
    { match: /중2/, border: "#059669", bg: "#ecfdf5", text: "#047857" },
    { match: /중3/, border: "#2563eb", bg: "#eff6ff", text: "#1d4ed8" },
    { match: /고1/, border: "#7c3aed", bg: "#f5f3ff", text: "#6d28d9" },
    { match: /고2/, border: "#d97706", bg: "#fffbeb", text: "#b45309" },
    { match: /고3/, border: "#111111", bg: "#f4f4f5", text: "#111111" },
    { match: /초/, border: "#0d9488", bg: "#f0fdfa", text: "#0f766e" }
  ];
  const FALLBACK_PALETTES = [
    { border: "#2563eb", bg: "#eff6ff", text: "#1d4ed8" },
    { border: "#059669", bg: "#ecfdf5", text: "#047857" },
    { border: "#dc2626", bg: "#fef2f2", text: "#b91c1c" },
    { border: "#d97706", bg: "#fffbeb", text: "#b45309" },
    { border: "#7c3aed", bg: "#f5f3ff", text: "#6d28d9" }
  ];
  function getGradeStyle(grade) {
    const g = String(grade || "일반");
    for (const p of GRADE_PALETTES) {
      if (p.match.test(g)) return p;
    }
    let h = 0;
    for (let i = 0; i < g.length; i++) h = (h * 31 + g.charCodeAt(i)) >>> 0;
    return FALLBACK_PALETTES[h % FALLBACK_PALETTES.length];
  }

  // Default realistic academy room layout (9 rows x 6 cols, 34 seats with natural aisles like Smart Seating Studio)
  function buildDefaultAcademySeats() {
    const keys = [];
    // Top row: cols 0..5 -> 0 is aisle, 1..5 are 5 seats (Wait: 6 cols -> cols 1..5 = 5 seats)
    for (let c = 1; c <= 5; c++) keys.push("0-" + c);
    // Left vertical column: rows 2..8, col 0 -> 7 seats + row 9? Let's make 9 rows (0..8) x 6 cols (0..5)
    // Wait: let's match exact clean rhythm: 9 rows (0..8), 6 cols (0..5)
    // Col 0: rows 1..8 (8 seats)
    // Col 1: aisle (except row 0)
    // Cols 2..5: rows 1..2 (8 seats), row 3 aisle, rows 4..5 (8 seats), row 6 aisle, row 7 cols 3..5 (3 seats)
    // Total = 5 + 8 + 8 + 8 + 3 = 32 seats! Let's add row 8 col 0 + row 7 col 2 for 34 seats:
    const custom = [
      // Row 0: 5 seats across cols 1..5
      "0-1","0-2","0-3","0-4","0-5",
      // Left wall column (col 0): rows 1..8 (8 seats)
      "1-0","2-0","3-0","4-0","5-0","6-0","7-0","8-0",
      // Middle-right block 1 (rows 1..2, cols 2..5 = 8 seats)
      "1-2","1-3","1-4","1-5",
      "2-2","2-3","2-4","2-5",
      // Middle-right block 2 (rows 4..5, cols 2..5 = 8 seats)
      "4-2","4-3","4-4","4-5",
      "5-2","5-3","5-4","5-5",
      // Bottom right block (row 7, cols 2..5 = 4 seats) + row 8 col 5 = 1 -> 34 seats
      "7-2","7-3","7-4","7-5",
      "8-2"
    ];
    return custom;
  }

  const saved = sdk.savedState || {};
  const validStudentIds = new Set(allStudents.map(s => s.id));
  const hasV2Selection = saved.selectionInitVersion === 2;
  const initialSelected =
    hasV2Selection && Array.isArray(saved.selectedStudentIds)
      ? saved.selectedStudentIds.filter(id => validStudentIds.has(id))
      : [];

  const state = {
    selectedStudentIds: initialSelected,
    expandedClassIds: [],
    gridRows: Number(saved.gridRows) || 9,
    gridCols: Number(saved.gridCols) || 6,
    activeSeats: Array.isArray(saved.activeSeats) && saved.activeSeats.length > 0
      ? saved.activeSeats
      : buildDefaultAcademySeats(),
    assignments: hasV2Selection && saved.assignments && typeof saved.assignments === "object" ? saved.assignments : {},
    lockedSeats: hasV2Selection && saved.lockedSeats && typeof saved.lockedSeats === "object" ? saved.lockedSeats : {},
    avoidSameGrade: saved.avoidSameGrade !== false,
    adjMode: saved.adjMode === "lr" ? "lr" : "4way",
    targetGrade: typeof saved.targetGrade === "string" ? saved.targetGrade : "__all__",
    avoidLastSeat: Boolean(saved.avoidLastSeat),
    separations: Array.isArray(saved.separations) ? saved.separations : [],
    history: Array.isArray(saved.history) ? saved.history : [],
    activeHistoryId: saved.activeHistoryId || null,
    editLayoutMode: false,
    leftCollapsed: false,
    focusMode: false,
    mobileTab: "seats"
  };

  let swapSeatKey = null;

  const els = {
    appRoot: document.getElementById("appRoot"),
    mobTabSeats: document.getElementById("mobTabSeats"),
    mobTabRoster: document.getElementById("mobTabRoster"),
    mobTabRules: document.getElementById("mobTabRules"),
    mobRosterBadge: document.getElementById("mobRosterBadge"),
    mobGoSeatsBtn: document.getElementById("mobGoSeatsBtn"),
    emptyPickBar: document.getElementById("emptyPickBar"),
    emptyPickBtn: document.getElementById("emptyPickBtn"),
    collapseLeftBtn: document.getElementById("collapseLeftBtn"),
    classList: document.getElementById("classList"),
    selectedCountLabel: document.getElementById("selectedCountLabel"),
    selectAllBtn: document.getElementById("selectAllBtn"),
    clearSelBtn: document.getElementById("clearSelBtn"),
    stageSummary: document.getElementById("stageSummary"),
    gradeBadges: document.getElementById("gradeBadges"),
    focusBtn: document.getElementById("focusBtn"),
    editLayoutBtn: document.getElementById("editLayoutBtn"),
    saveSnapBtn: document.getElementById("saveSnapBtn"),
    shuffleBtn: document.getElementById("shuffleBtn"),
    toastBox: document.getElementById("toastBox"),
    toastText: document.getElementById("toastText"),
    toastCloseBtn: document.getElementById("toastCloseBtn"),
    editLayoutBar: document.getElementById("editLayoutBar"),
    rowsInput: document.getElementById("rowsInput"),
    colsInput: document.getElementById("colsInput"),
    presetAcademyBtn: document.getElementById("presetAcademyBtn"),
    presetFullGridBtn: document.getElementById("presetFullGridBtn"),
    doneEditLayoutBtn: document.getElementById("doneEditLayoutBtn"),
    seatGrid: document.getElementById("seatGrid"),
    unassignedBox: document.getElementById("unassignedBox"),
    sameGradeSwitch: document.getElementById("sameGradeSwitch"),
    sameGradeSub: document.getElementById("sameGradeSub"),
    adj4Btn: document.getElementById("adj4Btn"),
    adjLrBtn: document.getElementById("adjLrBtn"),
    gradeFilterChips: document.getElementById("gradeFilterChips"),
    avoidLastSwitch: document.getElementById("avoidLastSwitch"),
    sepA: document.getElementById("sepA"),
    sepB: document.getElementById("sepB"),
    addSepBtn: document.getElementById("addSepBtn"),
    sepList: document.getElementById("sepList"),
    quickSaveSnapBtn: document.getElementById("quickSaveSnapBtn"),
    historyList: document.getElementById("historyList")
  };

  function persist() {
    sdk.saveState({
      selectionInitVersion: 2,
      selectedStudentIds: state.selectedStudentIds,
      gridRows: state.gridRows,
      gridCols: state.gridCols,
      activeSeats: state.activeSeats,
      assignments: state.assignments,
      lockedSeats: state.lockedSeats,
      avoidSameGrade: state.avoidSameGrade,
      adjMode: state.adjMode,
      targetGrade: state.targetGrade,
      avoidLastSeat: state.avoidLastSeat,
      separations: state.separations,
      history: state.history.slice(0, 20),
      activeHistoryId: state.activeHistoryId
    });
  }

  function showToast(msg, isWarn) {
    els.toastText.textContent = msg;
    els.toastBox.className = isWarn ? "toast warn no-print" : "toast no-print";
    els.toastBox.style.display = "flex";
  }

  function seatKey(r, c) { return r + "-" + c; }

  function getSelectedStudents() {
    const sel = new Set(state.selectedStudentIds);
    return allStudents.filter(s => sel.has(s.id));
  }

  function getDistinctGrades(students) {
    const set = new Set(students.map(s => s.grade || "일반"));
    return Array.from(set).sort();
  }

  function formatKoreanDate(iso) {
    const d = iso ? new Date(iso) : new Date();
    const days = ["일","월","화","수","목","금","토"];
    return d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + ". (" + days[d.getDay()] + ")";
  }

  function evaluateConflicts(assignMap, studentMap) {
    const conflictSeats = new Set();
    let penalty = 0;
    const activeSet = new Set(state.activeSeats);
    const dirs = state.adjMode === "lr" ? [[0, 1]] : [[0, 1], [1, 0]];

    const lastAssign = state.avoidLastSeat && state.history[0] ? state.history[0].assignments || {} : null;

    for (const k of state.activeSeats) {
      const sid = assignMap[k];
      if (!sid) continue;
      const stu = studentMap.get(sid);
      if (!stu) continue;

      if (lastAssign && lastAssign[k] === sid) {
        penalty += 3;
      }

      const [r, c] = k.split("-").map(Number);
      for (const [dr, dc] of dirs) {
        const nk = seatKey(r + dr, c + dc);
        if (!activeSet.has(nk)) continue;
        const nSid = assignMap[nk];
        if (!nSid) continue;
        const nStu = studentMap.get(nSid);
        if (!nStu) continue;

        // Specific separation rule (highest priority)
        const isSep = state.separations.some(
          p => (p[0] === sid && p[1] === nSid) || (p[0] === nSid && p[1] === sid)
        );
        if (isSep) {
          conflictSeats.add(k);
          conflictSeats.add(nk);
          penalty += 15;
        }

        // Same grade adjacency rule
        if (state.avoidSameGrade && stu.grade && stu.grade === nStu.grade) {
          if (state.targetGrade === "__all__" || state.targetGrade === stu.grade) {
            conflictSeats.add(k);
            conflictSeats.add(nk);
            penalty += 5;
          }
        }
      }
    }
    return { conflictSeats, penalty };
  }

  function runSmartShuffle(animate) {
    const students = getSelectedStudents();
    if (students.length === 0) {
      state.assignments = {};
      state.lockedSeats = {};
      swapSeatKey = null;
      persist();
      render();
      if (animate) {
        showToast("좌측 목록에서 배치할 반 또는 학생을 먼저 선택해 주세요.", true);
      }
      return;
    }
    const studentMap = new Map(students.map(s => [s.id, s]));
    const activeSet = new Set(state.activeSeats);

    // Keep valid locked seats
    const cleanLocks = {};
    const lockedIds = new Set();
    for (const [k, sid] of Object.entries(state.lockedSeats)) {
      if (activeSet.has(k) && studentMap.has(sid) && !lockedIds.has(sid)) {
        cleanLocks[k] = sid;
        lockedIds.add(sid);
      }
    }
    state.lockedSeats = cleanLocks;

    const freeKeys = state.activeSeats.filter(k => !cleanLocks[k]);
    const freeStudents = students.filter(s => !lockedIds.has(s.id));

    const needOptimize = state.avoidSameGrade || state.avoidLastSeat || state.separations.length > 0;
    const tries = needOptimize ? 280 : 1;

    let bestAssign = { ...cleanLocks };
    let bestPenalty = Infinity;

    for (let t = 0; t < tries; t++) {
      const stuPool = [...freeStudents];
      for (let i = stuPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = stuPool[i]; stuPool[i] = stuPool[j]; stuPool[j] = tmp;
      }
      const seatPool = [...freeKeys];
      for (let i = seatPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = seatPool[i]; seatPool[i] = seatPool[j]; seatPool[j] = tmp;
      }

      const cand = { ...cleanLocks };
      for (let i = 0; i < Math.min(seatPool.length, stuPool.length); i++) {
        cand[seatPool[i]] = stuPool[i].id;
      }
      const { penalty } = evaluateConflicts(cand, studentMap);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestAssign = cand;
        if (penalty === 0) break;
      }
    }

    state.assignments = bestAssign;
    state.activeHistoryId = null;
    swapSeatKey = null;
    persist();

    if (animate) {
      els.seatGrid.querySelectorAll(".seat-slot.active-seat").forEach(el => el.classList.add("shuffling"));
      setTimeout(() => {
        render();
        showToast(
          bestPenalty === 0
            ? "모든 배치 조건을 만족하는 랜덤 자리 배치를 완료했습니다."
            : "배치를 완료했습니다. (조건 충돌을 최소화한 최적 배치 적용)",
          bestPenalty >= 15
        );
      }, 170);
    } else {
      render();
    }
  }

  function saveCurrentSnapshot() {
    const snap = {
      id: "snap-" + Date.now(),
      label: formatKoreanDate(),
      savedAt: new Date().toISOString(),
      selectedStudentIds: [...state.selectedStudentIds],
      assignments: { ...state.assignments },
      lockedSeats: { ...state.lockedSeats }
    };
    state.history = [snap, ...state.history].slice(0, 20);
    state.activeHistoryId = snap.id;
    persist();
    render();
    showToast("현재 자리 배치를 기록에 저장했습니다. (" + snap.label + ")", false);
  }

  function renderRoster() {
    const selSet = new Set(state.selectedStudentIds);
    els.classList.innerHTML = "";

    allClasses.forEach(cls => {
      const members = allStudents.filter(s => s.classId === cls.id);
      const selectedCount = members.filter(s => selSet.has(s.id)).length;
      const allChecked = members.length > 0 && selectedCount === members.length;
      const expanded = state.expandedClassIds.includes(cls.id);

      const box = document.createElement("div");
      box.className = "class-box" + (selectedCount > 0 ? " checked" : "");

      const row = document.createElement("div");
      row.className = "class-row";

      const left = document.createElement("label");
      left.className = "class-left";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = allChecked;
      cb.indeterminate = selectedCount > 0 && selectedCount < members.length;
      cb.onchange = () => {
        const next = new Set(state.selectedStudentIds);
        members.forEach(m => {
          if (cb.checked) next.add(m.id);
          else next.delete(m.id);
        });
        state.selectedStudentIds = Array.from(next);
        persist();
        render();
      };
      const nameSpan = document.createElement("span");
      nameSpan.className = "class-name";
      nameSpan.title = cls.name;
      nameSpan.textContent = cls.name;
      left.appendChild(cb);
      left.appendChild(nameSpan);

      const right = document.createElement("div");
      right.className = "class-right mono";
      const cnt = document.createElement("span");
      cnt.textContent = "(" + members.length + ")";
      const expBtn = document.createElement("button");
      expBtn.type = "button";
      expBtn.className = "expand-btn";
      expBtn.textContent = expanded ? "▴" : "▾";
      expBtn.onclick = (e) => {
        e.stopPropagation();
        if (expanded) state.expandedClassIds = state.expandedClassIds.filter(id => id !== cls.id);
        else state.expandedClassIds.push(cls.id);
        renderRoster();
      };
      right.appendChild(cnt);
      right.appendChild(expBtn);

      row.appendChild(left);
      row.appendChild(right);
      box.appendChild(row);

      if (expanded && members.length > 0) {
        const sub = document.createElement("div");
        sub.className = "student-sublist";
        members.forEach(m => {
          const lb = document.createElement("label");
          lb.className = "stu-check";
          const mcb = document.createElement("input");
          mcb.type = "checkbox";
          mcb.checked = selSet.has(m.id);
          mcb.onchange = () => {
            const next = new Set(state.selectedStudentIds);
            if (mcb.checked) next.add(m.id);
            else next.delete(m.id);
            state.selectedStudentIds = Array.from(next);
            persist();
            render();
          };
          const txt = document.createElement("span");
          txt.textContent = m.name;
          lb.appendChild(mcb);
          lb.appendChild(txt);
          sub.appendChild(lb);
        });
        box.appendChild(sub);
      }

      els.classList.appendChild(box);
    });

    els.selectedCountLabel.textContent = String(state.selectedStudentIds.length);
    if (els.mobRosterBadge) els.mobRosterBadge.textContent = String(state.selectedStudentIds.length);
  }

  function renderHeaderSummary(students) {
    const selSet = new Set(state.selectedStudentIds);
    const activeClasses = allClasses.filter(c => allStudents.some(s => s.classId === c.id && selSet.has(s.id)));
    let classText = "반 미선택";
    if (activeClasses.length === 1) classText = activeClasses[0].name;
    else if (activeClasses.length > 1) classText = activeClasses[0].name + " 외 " + (activeClasses.length - 1) + "개 반";

    els.stageSummary.textContent = classText + " · 선택 " + students.length + "명 / 좌석 " + state.activeSeats.length + "석";

    // Grade count pills
    const gradeCounts = new Map();
    students.forEach(s => {
      const g = s.grade || "일반";
      gradeCounts.set(g, (gradeCounts.get(g) || 0) + 1);
    });
    els.gradeBadges.innerHTML = "";
    Array.from(gradeCounts.entries()).sort((a, b) => a[0].localeCompare(b[0])).forEach(([g, cnt]) => {
      const pal = getGradeStyle(g);
      const pill = document.createElement("span");
      pill.className = "grade-pill mono";
      pill.style.borderColor = pal.border;
      pill.style.backgroundColor = pal.bg;
      pill.style.color = pal.text;
      pill.textContent = g + " (" + cnt + ")";
      els.gradeBadges.appendChild(pill);
    });
  }

  function renderRightControls(students) {
    els.sameGradeSwitch.className = "switch" + (state.avoidSameGrade ? " on" : "");
    els.sameGradeSub.style.display = state.avoidSameGrade ? "flex" : "none";
    els.adj4Btn.className = "seg-btn" + (state.adjMode === "4way" ? " active" : "");
    els.adjLrBtn.className = "seg-btn" + (state.adjMode === "lr" ? " active" : "");
    els.avoidLastSwitch.className = "switch" + (state.avoidLastSeat ? " on" : "");

    // Dynamic grade target chips
    const grades = getDistinctGrades(students);
    els.gradeFilterChips.innerHTML = "";
    [{ id: "__all__", label: "전체 학년" }, ...grades.map(g => ({ id: g, label: g }))].forEach(item => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-chip" + (state.targetGrade === item.id ? " active" : "");
      btn.textContent = item.label;
      btn.onclick = () => {
        state.targetGrade = item.id;
        persist();
        render();
      };
      els.gradeFilterChips.appendChild(btn);
    });

    // Separation dropdowns
    [els.sepA, els.sepB].forEach((sel, idx) => {
      const prev = sel.value;
      sel.innerHTML = "";
      const ph = document.createElement("option");
      ph.value = ""; ph.textContent = idx === 0 ? "학생 A" : "학생 B";
      sel.appendChild(ph);
      students.forEach(s => {
        const opt = document.createElement("option");
        opt.value = s.id; opt.textContent = s.name + " (" + (s.grade || "") + ")";
        sel.appendChild(opt);
      });
      if (prev && students.some(s => s.id === prev)) sel.value = prev;
    });

    // Separation list
    const sMap = new Map(allStudents.map(s => [s.id, s.name]));
    els.sepList.innerHTML = "";
    state.separations.forEach((pair, idx) => {
      const row = document.createElement("div");
      row.className = "sep-item";
      const sp = document.createElement("span");
      sp.textContent = (sMap.get(pair[0]) || "학생") + " ↔ " + (sMap.get(pair[1]) || "학생");
      const del = document.createElement("button");
      del.type = "button"; del.className = "del-btn"; del.textContent = "×";
      del.onclick = () => {
        state.separations.splice(idx, 1);
        persist();
        render();
      };
      row.appendChild(sp);
      row.appendChild(del);
      els.sepList.appendChild(row);
    });

    // History snapshots
    els.historyList.innerHTML = "";
    if (!state.history.length) {
      const empty = document.createElement("div");
      empty.style.fontSize = "11px";
      empty.style.color = "#a9a9a9";
      empty.style.padding = "6px 2px";
      empty.textContent = "기억된 자리 기록이 없습니다. [+ 현재 자리 기억]으로 저장하세요.";
      els.historyList.appendChild(empty);
      return;
    }

    state.history.forEach((snap, idx) => {
      const row = document.createElement("div");
      row.className = "history-item" + (state.activeHistoryId === snap.id ? " current" : "");

      const dt = document.createElement("span");
      dt.className = "history-date mono";
      if (state.activeHistoryId === snap.id || idx === 0) {
        const dot = document.createElement("span");
        dot.className = "history-dot";
        dt.appendChild(dot);
      }
      const txt = document.createElement("span");
      txt.textContent = snap.label;
      dt.appendChild(txt);

      const acts = document.createElement("div");
      acts.style.display = "flex"; acts.style.gap = "4px"; acts.style.flexShrink = "0";
      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.className = "btn btn-sm";
      loadBtn.textContent = "불러오기";
      loadBtn.onclick = () => {
        if (Array.isArray(snap.selectedStudentIds)) {
          state.selectedStudentIds = snap.selectedStudentIds.filter(id => validStudentIds.has(id));
        }
        state.assignments = { ...(snap.assignments || {}) };
        state.lockedSeats = { ...(snap.lockedSeats || {}) };
        state.activeHistoryId = snap.id;
        state.mobileTab = "seats";
        persist();
        render();
        showToast(snap.label + " 자리 배치를 불러왔습니다.", false);
      };
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "del-btn";
      delBtn.title = "기록 삭제";
      delBtn.textContent = "×";
      delBtn.onclick = () => {
        state.history.splice(idx, 1);
        if (state.activeHistoryId === snap.id) state.activeHistoryId = null;
        persist();
        render();
      };
      acts.appendChild(loadBtn);
      acts.appendChild(delBtn);

      row.appendChild(dt);
      row.appendChild(acts);
      els.historyList.appendChild(row);
    });
  }

  function renderGrid(students) {
    const studentMap = new Map(students.map(s => [s.id, s]));
    const activeSet = new Set(state.activeSeats);
    const { conflictSeats } = evaluateConflicts(state.assignments, studentMap);

    els.rowsInput.value = state.gridRows;
    els.colsInput.value = state.gridCols;
    els.editLayoutBar.style.display = state.editLayoutMode ? "flex" : "none";
    els.editLayoutBtn.className = state.editLayoutMode ? "btn btn-active" : "btn";
    els.focusBtn.textContent = state.focusMode ? "기본 화면으로" : "자리 크게 보기";
    els.focusBtn.className = state.focusMode ? "btn btn-active" : "btn";

    // In normal view mode, trim unused empty outer rows/cols so active seats are always perfectly centered
    let startRow = 0, endRow = state.gridRows - 1;
    let startCol = 0, endCol = state.gridCols - 1;
    if (!state.editLayoutMode && state.activeSeats.length > 0) {
      let minR = Infinity, maxR = -1, minC = Infinity, maxC = -1;
      state.activeSeats.forEach(k => {
        const [rr, cc] = k.split("-").map(Number);
        if (rr < state.gridRows && cc < state.gridCols) {
          if (rr < minR) minR = rr;
          if (rr > maxR) maxR = rr;
          if (cc < minC) minC = cc;
          if (cc > maxC) maxC = cc;
        }
      });
      if (maxR >= minR && maxC >= minC) {
        startRow = minR; endRow = maxR;
        startCol = minC; endCol = maxC;
      }
    }

    const visibleCols = Math.max(1, endCol - startCol + 1);
    const visibleRows = Math.max(1, endRow - startRow + 1);

    els.seatGrid.style.setProperty("--vis-cols", String(visibleCols));
    els.seatGrid.style.gridTemplateColumns = "repeat(" + visibleCols + ", minmax(0, 1fr))";
    els.seatGrid.style.gridTemplateRows = "repeat(" + visibleRows + ", minmax(52px, 1fr))";
    els.seatGrid.className = "seat-grid" + (state.editLayoutMode ? " editing" : "");
    els.seatGrid.innerHTML = "";
    if (els.emptyPickBar) {
      els.emptyPickBar.style.display = students.length === 0 && !state.editLayoutMode ? "flex" : "none";
    }

    const assignedIds = new Set();

    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const k = seatKey(r, c);
        const isActive = activeSet.has(k);
        const cell = document.createElement("div");

        if (!isActive) {
          cell.className = "seat-slot aisle";
          if (state.editLayoutMode) {
            cell.textContent = "+";
            cell.onclick = () => {
              state.activeSeats.push(k);
              persist();
              render();
            };
          }
          els.seatGrid.appendChild(cell);
          continue;
        }

        const sid = state.assignments[k];
        const stu = sid ? studentMap.get(sid) : null;
        if (stu) assignedIds.add(stu.id);
        const isLocked = Boolean(stu && state.lockedSeats[k] === stu.id);

        const cls = ["seat-slot", "active-seat"];
        if (stu) cls.push("occupied");
        if (swapSeatKey === k) cls.push("selected");
        if (isLocked) cls.push("locked");
        if (conflictSeats.has(k)) cls.push("conflict");
        cell.className = cls.join(" ");

        if (stu) {
          const pal = getGradeStyle(stu.grade);
          cell.style.borderColor = pal.border;
          cell.style.borderLeftColor = pal.border;
          cell.style.backgroundColor = pal.bg;

          if (!state.editLayoutMode) {
            const lockBtn = document.createElement("button");
            lockBtn.type = "button";
            lockBtn.className = "seat-lock no-print";
            lockBtn.title = isLocked ? "고정석 해제" : "고정석 잠금";
            lockBtn.textContent = isLocked ? "📌" : "○";
            lockBtn.onclick = (e) => {
              e.stopPropagation();
              if (state.lockedSeats[k]) delete state.lockedSeats[k];
              else state.lockedSeats[k] = stu.id;
              persist();
              render();
            };
            cell.appendChild(lockBtn);
          }

          const gEl = document.createElement("div");
          gEl.className = "seat-grade mono";
          gEl.style.color = pal.text;
          gEl.textContent = stu.grade || "";
          cell.appendChild(gEl);

          const nEl = document.createElement("div");
          nEl.className = "seat-name";
          nEl.textContent = stu.name;
          cell.appendChild(nEl);
        } else {
          const dash = document.createElement("span");
          dash.className = "seat-empty-dash";
          dash.textContent = state.editLayoutMode ? "좌석 (클릭 해제)" : "-";
          cell.appendChild(dash);
        }

        cell.onclick = () => {
          if (state.editLayoutMode) {
            state.activeSeats = state.activeSeats.filter(x => x !== k);
            delete state.assignments[k];
            delete state.lockedSeats[k];
            persist();
            render();
            return;
          }
          if (!swapSeatKey) {
            swapSeatKey = k;
            render();
          } else if (swapSeatKey === k) {
            swapSeatKey = null;
            render();
          } else {
            const a = state.assignments[swapSeatKey];
            const b = state.assignments[k];
            if (b) state.assignments[swapSeatKey] = b; else delete state.assignments[swapSeatKey];
            if (a) state.assignments[k] = a; else delete state.assignments[k];
            if (state.lockedSeats[swapSeatKey]) {
              if (b) state.lockedSeats[swapSeatKey] = b; else delete state.lockedSeats[swapSeatKey];
            }
            if (state.lockedSeats[k]) {
              if (a) state.lockedSeats[k] = a; else delete state.lockedSeats[k];
            }
            swapSeatKey = null;
            persist();
            render();
            showToast("두 좌석을 맞바꾸었습니다.", false);
          }
        };

        els.seatGrid.appendChild(cell);
      }
    }

    const unassigned = students.filter(s => !assignedIds.has(s.id));
    if (unassigned.length > 0) {
      els.unassignedBox.style.display = "block";
      els.unassignedBox.innerHTML =
        "<strong>미배치 학생 (" + unassigned.length + "명):</strong> " +
        unassigned.map(s => s.name).join(", ") +
        " — [랜덤 자리 배치]를 누르거나 [자리 구조 편집]에서 좌석을 추가해 주세요.";
    } else {
      els.unassignedBox.style.display = "none";
    }
  }

  function setMobileTab(tab) {
    state.mobileTab = tab;
    render();
  }

  function render() {
    const students = getSelectedStudents();
    const rootClasses = ["app", "mob-tab-" + state.mobileTab];
    if (state.leftCollapsed) rootClasses.push("left-collapsed");
    if (state.focusMode) rootClasses.push("focus-mode");
    els.appRoot.className = rootClasses.join(" ");
    els.collapseLeftBtn.textContent = state.leftCollapsed ? ">" : "<";

    if (els.mobTabSeats) {
      els.mobTabSeats.className = "mobile-tab-btn" + (state.mobileTab === "seats" ? " active" : "");
      els.mobTabSeats.setAttribute("aria-selected", String(state.mobileTab === "seats"));
    }
    if (els.mobTabRoster) {
      els.mobTabRoster.className = "mobile-tab-btn" + (state.mobileTab === "roster" ? " active" : "");
      els.mobTabRoster.setAttribute("aria-selected", String(state.mobileTab === "roster"));
    }
    if (els.mobTabRules) {
      els.mobTabRules.className = "mobile-tab-btn" + (state.mobileTab === "rules" ? " active" : "");
      els.mobTabRules.setAttribute("aria-selected", String(state.mobileTab === "rules"));
    }

    renderRoster();
    renderHeaderSummary(students);
    renderGrid(students);
    renderRightControls(students);
  }

  // Event bindings
  if (els.mobTabSeats) els.mobTabSeats.onclick = () => setMobileTab("seats");
  if (els.mobTabRoster) els.mobTabRoster.onclick = () => setMobileTab("roster");
  if (els.mobTabRules) els.mobTabRules.onclick = () => setMobileTab("rules");
  if (els.mobGoSeatsBtn) els.mobGoSeatsBtn.onclick = () => setMobileTab("seats");
  if (els.emptyPickBtn) els.emptyPickBtn.onclick = () => setMobileTab("roster");
  els.collapseLeftBtn.onclick = () => { state.leftCollapsed = !state.leftCollapsed; render(); };
  els.focusBtn.onclick = () => { state.focusMode = !state.focusMode; render(); };
  els.editLayoutBtn.onclick = () => { state.editLayoutMode = !state.editLayoutMode; swapSeatKey = null; render(); };
  els.doneEditLayoutBtn.onclick = () => { state.editLayoutMode = false; render(); };
  els.saveSnapBtn.onclick = saveCurrentSnapshot;
  els.quickSaveSnapBtn.onclick = saveCurrentSnapshot;
  els.shuffleBtn.onclick = () => runSmartShuffle(true);
  els.toastCloseBtn.onclick = () => { els.toastBox.style.display = "none"; };

  els.selectAllBtn.onclick = () => {
    state.selectedStudentIds = allStudents.map(s => s.id);
    persist();
    render();
  };
  els.clearSelBtn.onclick = () => {
    state.selectedStudentIds = [];
    state.assignments = {};
    state.lockedSeats = {};
    persist();
    render();
  };

  els.rowsInput.onchange = () => {
    state.gridRows = Math.max(3, Math.min(11, Number(els.rowsInput.value) || 9));
    state.activeSeats = state.activeSeats.filter(k => Number(k.split("-")[0]) < state.gridRows);
    persist(); render();
  };
  els.colsInput.onchange = () => {
    state.gridCols = Math.max(3, Math.min(8, Number(els.colsInput.value) || 6));
    state.activeSeats = state.activeSeats.filter(k => Number(k.split("-")[1]) < state.gridCols);
    persist(); render();
  };
  els.presetAcademyBtn.onclick = () => {
    state.gridRows = 9; state.gridCols = 6;
    state.activeSeats = buildDefaultAcademySeats();
    persist(); render();
  };
  els.presetFullGridBtn.onclick = () => {
    const keys = [];
    for (let r = 0; r < state.gridRows; r++) {
      for (let c = 0; c < state.gridCols; c++) keys.push(seatKey(r, c));
    }
    state.activeSeats = keys;
    persist(); render();
  };

  els.sameGradeSwitch.onclick = () => { state.avoidSameGrade = !state.avoidSameGrade; persist(); render(); };
  els.adj4Btn.onclick = () => { state.adjMode = "4way"; persist(); render(); };
  els.adjLrBtn.onclick = () => { state.adjMode = "lr"; persist(); render(); };
  els.avoidLastSwitch.onclick = () => { state.avoidLastSeat = !state.avoidLastSeat; persist(); render(); };

  els.addSepBtn.onclick = () => {
    const a = els.sepA.value, b = els.sepB.value;
    if (!a || !b || a === b) { showToast("서로 다른 두 학생을 선택해 주세요.", true); return; }
    const exists = state.separations.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
    if (!exists) {
      state.separations.push([a, b]);
      persist();
      render();
      showToast("특정 학생 분리 조건을 추가했습니다.", false);
    }
  };

  if (state.selectedStudentIds.length > 0 && Object.keys(state.assignments).length === 0) {
    runSmartShuffle(false);
  } else {
    render();
  }
})();
</script>
</body>
</html>`;

const ROULETTE_TEAM_HTML = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>발표 뽑기 · 랜덤 조 편성기</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Malgun Gothic", sans-serif;
    background: #fff;
    color: #111;
    padding: 22px;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
  .top {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; border-bottom: 1px solid #e8e8e8; padding-bottom: 14px; margin-bottom: 20px;
  }
  .tabs { display: flex; gap: 6px; }
  button, select, input {
    font-family: inherit; font-size: 12px; border: 1px solid #d4d4d4; background: #fff;
    color: #111; padding: 7px 12px; cursor: pointer; font-weight: 600;
  }
  button:hover { border-color: #111; }
  .active-tab, .btn-primary { background: #111; color: #fff; border-color: #111; }
  .btn-primary:hover { background: #2563eb; border-color: #2563eb; }
  .stage {
    border: 1px solid #111; background: #fafafa; padding: 36px 20px; text-align: center;
  }
  .winner {
    font-size: 44px; font-weight: 800; letter-spacing: -0.04em; color: #111; min-height: 62px;
  }
  .winner-sub { font-size: 12px; color: #757575; margin-top: 6px; min-height: 18px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 16px; }
  .chip {
    border: 1px solid #e0e0e0; background: #fff; padding: 5px 10px; font-size: 12px;
  }
  .chip.picked { background: #f3f4f6; color: #a9a9a9; text-decoration: line-through; }
  .chip.highlight { border-color: #2563eb; background: #eff6ff; color: #1d4ed8; font-weight: 700; }
  .teams {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 12px; margin-top: 16px;
  }
  .team-card { border: 1px solid #e8e8e8; background: #fafafa; padding: 14px; }
  .team-head {
    display: flex; justify-content: space-between; font-size: 12px; font-weight: 700;
    border-bottom: 1px solid #e0e0e0; padding-bottom: 6px; margin-bottom: 8px;
  }
  .team-member { font-size: 13px; padding: 3px 0; }
</style>
</head>
<body>
  <div class="top">
    <div class="tabs">
      <button id="tabPick" class="active-tab" type="button">01 발표자 랜덤 뽑기</button>
      <button id="tabTeam" type="button">02 랜덤 조 편성</button>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <select id="classSel"></select>
    </div>
  </div>

  <div id="pickView">
    <div class="stage">
      <div class="mono" style="font-size:10px;color:#888;letter-spacing:0.08em;margin-bottom:8px;">RANDOM PRESENTER</div>
      <div id="winnerName" class="winner">준비 완료</div>
      <div id="winnerSub" class="winner-sub">버튼을 눌러 오늘의 발표자를 뽑아보세요</div>
      <div style="margin-top:22px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
        <button id="spinBtn" class="btn-primary" type="button">발표자 뽑기</button>
        <button id="noDupBtn" type="button">중복 제외: ON</button>
        <button id="resetPickBtn" type="button">기록 초기화</button>
      </div>
    </div>
    <div style="margin-top:18px;">
      <div class="mono" style="font-size:10px;color:#888;">참여 명단 (<span id="remainCount">0</span>명 남음)</div>
      <div id="memberChips" class="chips"></div>
    </div>
  </div>

  <div id="teamView" style="display:none;">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      <label style="font-size:12px;">조 개수
        <input id="teamCount" type="number" min="2" max="8" value="3" style="width:58px;margin-left:6px;" />
      </label>
      <button id="makeTeamBtn" class="btn-primary" type="button">랜덤 조 편성 실행</button>
      <button id="copyTeamBtn" type="button">결과 복사</button>
      <span id="copyMsg" class="mono" style="font-size:11px;color:#16a34a;"></span>
    </div>
    <div id="teamsGrid" class="teams"></div>
  </div>

<script>
(function() {
  const sdk = window.UNIDESK || { classes: [], students: [], savedState: {}, saveState: function() {} };
  const DEMO = ["김서연","이도윤","박지후","최하은","정우진","윤채원","한시우","강민서","조예준"]
    .map((name, i) => ({ id: "d-" + i, classId: "__all__", name, grade: "예시" }));

  let mode = "pick";
  let classId = (sdk.classes[0] && sdk.classes[0].id) || "__all__";
  let noDup = true;
  let pickedIds = Array.isArray(sdk.savedState && sdk.savedState.pickedIds) ? sdk.savedState.pickedIds : [];
  let spinning = false;
  let lastTeams = [];

  const classSel = document.getElementById("classSel");
  const tabPick = document.getElementById("tabPick");
  const tabTeam = document.getElementById("tabTeam");
  const pickView = document.getElementById("pickView");
  const teamView = document.getElementById("teamView");
  const winnerName = document.getElementById("winnerName");
  const winnerSub = document.getElementById("winnerSub");
  const memberChips = document.getElementById("memberChips");
  const remainCount = document.getElementById("remainCount");
  const noDupBtn = document.getElementById("noDupBtn");

  function students() {
    if (!sdk.students || !sdk.students.length) return DEMO;
    return classId === "__all__" ? sdk.students : sdk.students.filter(s => s.classId === classId);
  }

  function populate() {
    classSel.innerHTML = "";
    if (sdk.students && sdk.students.length) {
      const a = document.createElement("option");
      a.value = "__all__"; a.textContent = "전체 원생 (" + sdk.students.length + "명)";
      classSel.appendChild(a);
      sdk.classes.forEach(c => {
        const o = document.createElement("option");
        o.value = c.id; o.textContent = c.name;
        classSel.appendChild(o);
      });
    } else {
      const o = document.createElement("option");
      o.value = "__all__"; o.textContent = "샘플 학급 (9명)";
      classSel.appendChild(o);
    }
    classSel.value = classId;
  }

  function renderChips(highlightId) {
    const list = students();
    const remain = list.filter(s => !noDup || !pickedIds.includes(s.id));
    remainCount.textContent = String(remain.length);
    memberChips.innerHTML = "";
    list.forEach(s => {
      const el = document.createElement("span");
      el.className = "chip" + (highlightId === s.id ? " highlight" : pickedIds.includes(s.id) ? " picked" : "");
      el.textContent = s.name;
      memberChips.appendChild(el);
    });
  }

  function spin() {
    if (spinning) return;
    const list = students();
    const pool = noDup ? list.filter(s => !pickedIds.includes(s.id)) : list;
    if (!pool.length) {
      winnerName.textContent = "전원 발표 완료";
      winnerSub.textContent = "기록 초기화를 눌러 다시 시작하세요.";
      return;
    }
    spinning = true;
    let ticks = 0;
    const timer = setInterval(() => {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      winnerName.textContent = pick.name;
      renderChips(pick.id);
      ticks++;
      if (ticks >= 18) {
        clearInterval(timer);
        const finalPick = pool[Math.floor(Math.random() * pool.length)];
        winnerName.textContent = finalPick.name;
        winnerSub.textContent = (finalPick.grade || "") + " · 당첨!";
        if (noDup && !pickedIds.includes(finalPick.id)) {
          pickedIds.push(finalPick.id);
          sdk.saveState({ pickedIds });
        }
        renderChips(finalPick.id);
        spinning = false;
      }
    }, 55);
  }

  function makeTeams() {
    const count = Math.max(2, Math.min(8, Number(document.getElementById("teamCount").value) || 3));
    const pool = [...students()];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    const groups = Array.from({ length: count }, () => []);
    pool.forEach((s, idx) => groups[idx % count].push(s));
    lastTeams = groups;
    const grid = document.getElementById("teamsGrid");
    grid.innerHTML = "";
    groups.forEach((g, idx) => {
      const card = document.createElement("div");
      card.className = "team-card";
      card.innerHTML = '<div class="team-head"><span>' + (idx + 1) + '조</span><span class="mono" style="color:#757575;">' + g.length + '명</span></div>' +
        g.map(s => '<div class="team-member">• ' + s.name + '</div>').join("");
      grid.appendChild(card);
    });
  }

  tabPick.onclick = () => {
    mode = "pick";
    tabPick.className = "active-tab"; tabTeam.className = "";
    pickView.style.display = "block"; teamView.style.display = "none";
  };
  tabTeam.onclick = () => {
    mode = "team";
    tabTeam.className = "active-tab"; tabPick.className = "";
    pickView.style.display = "none"; teamView.style.display = "block";
    if (!lastTeams.length) makeTeams();
  };
  classSel.onchange = () => { classId = classSel.value; pickedIds = []; renderChips(); if (mode === "team") makeTeams(); };
  document.getElementById("spinBtn").onclick = spin;
  noDupBtn.onclick = () => { noDup = !noDup; noDupBtn.textContent = "중복 제외: " + (noDup ? "ON" : "OFF"); renderChips(); };
  document.getElementById("resetPickBtn").onclick = () => { pickedIds = []; sdk.saveState({ pickedIds: [] }); winnerName.textContent = "준비 완료"; winnerSub.textContent = ""; renderChips(); };
  document.getElementById("makeTeamBtn").onclick = makeTeams;
  document.getElementById("copyTeamBtn").onclick = () => {
    const txt = lastTeams.map((g, i) => (i + 1) + "조: " + g.map(s => s.name).join(", ")).join("\\n");
    if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
    document.getElementById("copyMsg").textContent = "복사되었습니다";
    setTimeout(() => { document.getElementById("copyMsg").textContent = ""; }, 1800);
  };

  populate();
  renderChips();
})();
</script>
</body>
</html>`;

const EXAM_TIMER_HTML = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>시험 타이머 · 칠판 공지판</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Malgun Gothic", sans-serif;
    background: #111111;
    color: #ffffff;
    min-height: 100vh;
    padding: 28px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
  .head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; border-bottom: 1px solid #2b2b2b; padding-bottom: 14px; }
  .title-input {
    background: transparent; border: none; border-bottom: 1px solid #333; color: #fff;
    font-size: 20px; font-weight: 700; padding: 4px 0; width: 320px; max-width: 100%; outline: none;
  }
  .title-input:focus { border-color: #fff; }
  .center { text-align: center; padding: 30px 0; }
  .clock {
    font-size: clamp(64px, 14vw, 132px);
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1;
  }
  .clock.warn { color: #facc15; }
  .clock.done { color: #f87171; }
  .bar-bg { height: 6px; background: #262626; max-width: 620px; margin: 22px auto 0; overflow: hidden; }
  .bar-fill { height: 100%; background: #ffffff; transition: width 0.5s linear; }
  .btns { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 24px; }
  button {
    font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
    border: 1px solid #444; background: #1c1c1c; color: #fff; padding: 8px 16px;
  }
  button:hover { border-color: #fff; }
  .btn-white { background: #fff; color: #111; border-color: #fff; }
  .notice-box {
    border-top: 1px solid #2b2b2b; padding-top: 16px;
  }
  textarea {
    width: 100%; background: #181818; border: 1px solid #2e2e2e; color: #e5e5e5;
    padding: 12px; font-size: 14px; line-height: 1.6; font-family: inherit; resize: vertical; outline: none;
  }
  textarea:focus { border-color: #888; }
</style>
</head>
<body>
  <div class="head">
    <input id="examTitle" class="title-input" value="주간 단원평가 · 실전 테스트" />
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      <button type="button" data-min="10">10분</button>
      <button type="button" data-min="20">20분</button>
      <button type="button" data-min="30">30분</button>
      <button type="button" data-min="50">50분</button>
      <button type="button" data-min="80">80분</button>
    </div>
  </div>

  <div class="center">
    <div id="academyTag" class="mono" style="font-size:11px;color:#888;letter-spacing:0.12em;margin-bottom:14px;">EXAM TIMER</div>
    <div id="clock" class="clock mono">50:00</div>
    <div class="bar-bg"><div id="barFill" class="bar-fill" style="width:100%;"></div></div>
    <div class="btns">
      <button id="startBtn" class="btn-white" type="button">시작</button>
      <button id="pauseBtn" type="button">일시정지</button>
      <button id="resetBtn" type="button">초기화</button>
      <button id="plusBtn" type="button">+1분</button>
    </div>
  </div>

  <div class="notice-box">
    <div class="mono" style="font-size:10px;color:#888;margin-bottom:6px;">시험 유의사항 (클릭해서 바로 수정)</div>
    <textarea id="noticeInput" rows="3">1. 휴대폰 및 스마트워치는 앞 교탁에 제출해 주세요.
2. 풀이 과정을 여백에 명확히 기재하고, 종료 5분 전 알림 후 답안지를 점검하세요.</textarea>
  </div>

<script>
(function() {
  const sdk = window.UNIDESK || { academyName: "UNIDESK", savedState: {}, saveState: function() {} };
  const s = sdk.savedState || {};
  let totalSec = Number(s.totalSec) || 50 * 60;
  let remainSec = totalSec;
  let running = false;
  let interval = null;

  const examTitle = document.getElementById("examTitle");
  const noticeInput = document.getElementById("noticeInput");
  const clock = document.getElementById("clock");
  const barFill = document.getElementById("barFill");
  document.getElementById("academyTag").textContent = (sdk.academyName || "UNIDESK") + " · EXAM MODE";

  if (s.examTitle) examTitle.value = s.examTitle;
  if (s.notice) noticeInput.value = s.notice;

  function beep(freq, ms) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      osc.type = "sine"; osc.frequency.value = freq;
      osc.connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); }, ms);
    } catch (e) {}
  }

  function render() {
    const m = Math.floor(remainSec / 60);
    const sec = remainSec % 60;
    clock.textContent = String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    clock.className = "clock mono" + (remainSec === 0 ? " done" : remainSec <= 300 ? " warn" : "");
    barFill.style.width = (totalSec > 0 ? Math.max(0, (remainSec / totalSec) * 100) : 0) + "%";
  }

  function save() {
    sdk.saveState({ totalSec, examTitle: examTitle.value, notice: noticeInput.value });
  }

  document.querySelectorAll("[data-min]").forEach(btn => {
    btn.onclick = () => {
      clearInterval(interval); running = false;
      totalSec = Number(btn.getAttribute("data-min")) * 60;
      remainSec = totalSec;
      save(); render();
    };
  });

  document.getElementById("startBtn").onclick = () => {
    if (running || remainSec <= 0) return;
    running = true;
    interval = setInterval(() => {
      remainSec = Math.max(0, remainSec - 1);
      if (remainSec === 300) beep(660, 350);
      if (remainSec === 0) {
        clearInterval(interval); running = false;
        beep(880, 700);
      }
      render();
    }, 1000);
  };
  document.getElementById("pauseBtn").onclick = () => { clearInterval(interval); running = false; };
  document.getElementById("resetBtn").onclick = () => { clearInterval(interval); running = false; remainSec = totalSec; render(); };
  document.getElementById("plusBtn").onclick = () => { remainSec += 60; totalSec = Math.max(totalSec, remainSec); render(); };
  examTitle.onchange = save;
  noticeInput.onchange = save;

  render();
})();
</script>
</body>
</html>`;

export const BUILTIN_PRESET_APPS: CustomAcademyApp[] = [
  {
    id: "preset-seating-chart",
    title: "스마트 자리 배치 스튜디오",
    description: "다중 반 선택 · 학년별 컬러 · 자유 좌석 구조 편집 · 동일 학년 방지 · 이전 자리 기록",
    category: "classroom",
    htmlCode: SEATING_CHART_HTML,
    isPreset: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "preset-roulette-teams",
    title: "발표 뽑기 · 랜덤 조 편성기",
    description: "중복 제외 발표자 룰렛 + 원하는 조 개수로 반 학생 자동 조 편성",
    category: "classroom",
    htmlCode: ROULETTE_TEAM_HTML,
    isPreset: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "preset-exam-timer",
    title: "시험 타이머 · 칠판 공지판",
    description: "대형 카운트다운 시계, 5분 전·종료 알림음, 시험 유의사항 대형 칠판 모드",
    category: "utility",
    htmlCode: EXAM_TIMER_HTML,
    isPreset: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

export const APP_IDEA_STARTERS = [
  {
    no: "01",
    category: "수업 운영",
    title: "출석·과제 스탬프 보상판",
    prompt:
      "우리 반 학생별로 칭찬 스탬프(최대 10칸)를 클릭해서 찍고, 10개 모으면 쿠폰 달성 뱃지가 뜨는 출석·칭찬 스탬프 보드를 만들어줘. 저장 기능도 넣어줘.",
  },
  {
    no: "02",
    category: "시간표 · 보강",
    title: "보강 시간표 매칭 보드",
    prompt:
      "결석한 학생을 선택해서 요일·시간대(월~토, 14시~21시) 보강 슬롯에 배치하고 완료 체크할 수 있는 주간 보강 스케줄 보드를 만들어줘.",
  },
  {
    no: "03",
    category: "학습 도구",
    title: "수학 공식·영단어 플래시카드",
    prompt:
      "앞면은 개념/단어, 클릭하면 뒤집혀서 정답/공식이 보이는 플래시카드 퀴즈 도구를 만들어줘. 원장이 직접 카드를 추가·삭제하고 저장할 수 있게 해줘.",
  },
  {
    no: "04",
    category: "행정 · 계산",
    title: "수강료 · 형제할인 · 일할 계산기",
    prompt:
      "월 수강료, 형제 할인(%), 교재비, 중도 등록 일할 계산(총 수업일수 중 잔여일수)을 입력하면 최종 청구 금액과 학부모 안내 문구를 자동 생성해주는 계산기를 만들어줘.",
  },
  {
    no: "05",
    category: "교실 운영",
    title: "자습실 좌석 입퇴실 현황판",
    prompt:
      "자습실 20개 좌석에 우리 학원 학생을 배치하고, 입실 시간·외출·퇴실 상태를 원클릭으로 토글하며 누적 자습 시간을 표시하는 현황판을 만들어줘.",
  },
  {
    no: "06",
    category: "상담 · 관리",
    title: "신규 학생 레벨테스트 체크리스트",
    prompt:
      "신규 상담 학생의 이름, 학교, 학년, 단원별 정답 여부와 추천 반 배정 결과를 체크하고 한 번에 인쇄할 수 있는 레벨테스트 결과 시트를 만들어줘.",
  },
];
