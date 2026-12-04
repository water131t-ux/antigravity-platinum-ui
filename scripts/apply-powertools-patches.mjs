#!/usr/bin/env node
/**
 * Idempotently applies MIT-compatible local telemetry enhancements to an installed
 * WhiteBr1ck/agy-powertools copy:
 *   1. lib/session-parser.mjs:
 *      Exposes per-turn `responseTokens`, `contextUsedTokens`, `contextMaxTokens`,
 *      and `streamingMs` alongside existing usage and speed metrics.
 *   2. lib/native-ui.js:
 *      Upgrades `ResponseTurnMeta` to render a crisp turn-end summary line
 *      (`Model · In ... · Out ... · Cache ... · ... tok/s`) below the response
 *      action bar, plus a structured hover/focus detail card (context usage,
 *      output thinking/text split, cumulative input/cache hit rate, and
 *      streaming vs. end-to-end speed & duration) with viewport clamping.
 * Validates both files with `node --check` and gracefully recycles ONLY the
 * agy-powertools sidecar via its local runtime `/stop` endpoint (never Antigravity.exe)
 * so Antigravity's `restart_policy: "always"` automatically respawns it with a
 * fresh `bundleHash`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const dryRun = process.argv.includes('--dry-run');
const noRestart = process.argv.includes('--no-restart');
const ptDir = join(homedir(), '.gemini', 'config', 'plugins', 'agy-powertools');
const runtimeDir = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', 'runtime');

const parserPath = join(ptDir, 'lib', 'session-parser.mjs');
const uiPath = join(ptDir, 'lib', 'native-ui.js');
const sidebarMonitorPath = join(ptDir, 'lib', 'native-sidebar-monitor.js');
const i18nPath = join(ptDir, 'lib', 'native-i18n.js');
const clientPath = join(ptDir, 'lib', 'native-client.js');

if (!existsSync(parserPath) || !existsSync(uiPath) || !existsSync(sidebarMonitorPath) || !existsSync(i18nPath) || !existsSync(clientPath)) {
  console.error(`[pt-patch] agy-powertools not found under ${ptDir}`);
  process.exit(1);
}

function readNormalized(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { text: raw.replace(/\r\n/g, '\n'), eol };
}

function writeWithEol(filePath, text, eol) {
  writeFileSync(filePath, eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text, 'utf8');
}

function replaceExact(src, target, replacement, label) {
  if (!src.includes(target)) {
    throw new Error(`Patch target not found (${label}). Upstream agy-powertools version may have changed.`);
  }
  return src.replace(target, replacement);
}

// 1. Patch lib/session-parser.mjs
let parserChanged = false;
{
  const { text, eol } = readNormalized(parserPath);
  const marker = 't.contextUsedTokens = turnCtxSnap';
  if (text.includes(marker)) {
    console.log('[pt-patch] lib/session-parser.mjs already patched.');
  } else {
    const target = [
      '    t.outputTokens = genOutput;',
      '    t.thinkingTokens = genThinking;',
      '    t.cacheHitPercent = t.totalInputTokens > 0 ? Number((genCache / t.totalInputTokens * 100).toFixed(1)) : null;',
      '    t.requestCount = turnGens.length;',
      '',
      '    let sumOut = 0, sumDur = 0;',
      '    for (const g of turnGens) {',
      '      if (!(g.outputTokens > 0)) continue;',
      '      const { tpsDurationMs: dur } = resolveRequestSpeed(g);',
      '      if (dur != null && dur > 0) {',
      '        sumOut += g.outputTokens;',
      '        sumDur += dur;',
      '      }',
      '    }',
      '    t.tps = sumDur > 0 ? Number((sumOut * 1000 / sumDur).toFixed(1)) : null;',
    ].join('\n');

    const replacement = [
      '    t.outputTokens = genOutput;',
      '    t.thinkingTokens = genThinking;',
      '    t.responseTokens = Math.max(0, genOutput - genThinking);',
      '    t.cacheHitPercent = t.totalInputTokens > 0 ? Number((genCache / t.totalInputTokens * 100).toFixed(1)) : null;',
      '    t.requestCount = turnGens.length;',
      '',
      '    const turnCtxGens = contextGenerations(turnGens);',
      '    const lastTurnCtxGen = turnCtxGens.at(-1)',
      '      || turnGens.filter(g => number(g.providerInputTokens) > 0 || number(g.inputTokens) + number(g.cacheReadTokens) > 0 || number(g.context?.usedTokens) > 0).at(-1)',
      '      || null;',
      '    const turnCtxSnap = lastTurnCtxGen ? contextSnapshot(lastTurnCtxGen, t.contextTokens) : null;',
      '    t.contextUsedTokens = turnCtxSnap?.usedTokens > 0 ? Math.round(turnCtxSnap.usedTokens) : (t.contextTokens > 0 ? Math.round(t.contextTokens) : null);',
      '    t.contextMaxTokens = turnCtxSnap?.maxTokens > 0 ? Math.round(turnCtxSnap.maxTokens) : (turnCtxSnap?.reportedMaxTokens > 0 ? Math.round(turnCtxSnap.reportedMaxTokens) : null);',
      '',
      '    let sumOut = 0, sumDur = 0;',
      '    for (const g of turnGens) {',
      '      if (!(g.outputTokens > 0)) continue;',
      '      const { tpsDurationMs: dur } = resolveRequestSpeed(g);',
      '      if (dur != null && dur > 0) {',
      '        sumOut += g.outputTokens;',
      '        sumDur += dur;',
      '      }',
      '    }',
      '    t.streamingMs = sumDur > 0 ? Math.round(sumDur) : null;',
      '    t.tps = sumDur > 0 ? Number((sumOut * 1000 / sumDur).toFixed(1)) : null;',
    ].join('\n');

    const updated = replaceExact(text, target, replacement, 'session-parser per-turn metrics');
    if (dryRun) {
      console.log('[dry-run] Would patch lib/session-parser.mjs');
    } else {
      writeWithEol(parserPath, updated, eol);
      parserChanged = true;
      console.log('[pt-patch] Patched lib/session-parser.mjs.');
    }
  }
}

// 2. Patch lib/native-ui.js (turn-end telemetry card + sidebar flex-col anchor fix)
let uiChanged = false;
{
  const { text, eol } = readNormalized(uiPath);
  let out = text;
  let dirty = false;

  const turnMetaMarker = "data-testid': 'agy-turn-meta-card'";
  if (out.includes(turnMetaMarker)) {
    console.log('[pt-patch] lib/native-ui.js turn-end telemetry already patched.');
  } else {
    const targetComp = [
      '    const turnValueSig = t => t ? JSON.stringify([t.turnNumber, t.status, t.stepIndexStart, t.stepIndexEnd,',
      '      t.durationMs, t.completedAtIso, t.toolCalls?.length, t.modelName, t.models, t.shortModel,',
      '      t.newInputTokens, t.cacheReadTokens, t.totalInputTokens, t.outputTokens, t.thinkingTokens,',
      '      t.cacheHitPercent, t.requestCount, t.tps, t.costUsd, t.isCompactionTurn, t.compactionCount, t.compactionDurationMs]) : \'\';',
      '    function ResponseTurnMeta({ turn }) {',
      '      const fmtCost = Number.isFinite(turn?.costUsd) && turn.costUsd >= 0 ? moneyText(turn.costUsd) : \'\';',
      '      if (!turn || (!turn.isCompactionTurn && !fmtCost && !turn.shortModel && !turn.totalInputTokens && !turn.outputTokens && turn.cacheHitPercent == null)) return null;',
      '      const compact = turn.isCompactionTurn === true;',
      '      const tipLines = compact ? [uiText(\'上下文压缩\', \'Context compaction\')] : [];',
      '      const modelFull = turn.models?.length ? turn.models.join(\' → \') : turn.modelName;',
      '      if (modelFull) tipLines.push(`${uiText(\'模型\', \'Model\')}: ${modelFull}`);',
      '      if (turn.totalInputTokens > 0) {',
      '        tipLines.push(`${uiText(\'总输入\', \'Total input\')}: ${tokens(turn.totalInputTokens)} (${uiText(\'新增\', \'New\')} ${tokens(turn.newInputTokens)} / ${uiText(\'缓存\', \'Cached\')} ${tokens(turn.cacheReadTokens)})`);',
      '      }',
      '      if (turn.cacheHitPercent != null) tipLines.push(`${uiText(\'缓存命中\', \'Cache hit\')}: ${turn.cacheHitPercent}%`);',
      '      if (turn.outputTokens > 0) tipLines.push(`${uiText(\'输出\', \'Output\')}: ${tokens(turn.outputTokens)}`);',
      '      if (turn.thinkingTokens > 0) tipLines.push(`${uiText(\'思考\', \'Thinking\')}: ${tokens(turn.thinkingTokens)}`);',
      '      if (turn.tps != null) tipLines.push(`${uiText(\'速度\', \'Speed\')}: ${turn.tps} tok/s`);',
      '      const count = compact ? turn.compactionCount : turn.requestCount;',
      '      if (count > 0) tipLines.push(`${uiText(\'请求\', \'Requests\')}: ${count}${uiText(\' 次\', \'\')}`);',
      '      if (compact && turn.durationMs != null) {',
      '        const time = duration(turn.durationMs);',
      '        tipLines.push(uiText(`压缩总耗时：${time}`, `Compaction duration: ${time}`));',
      '      }',
      '      if (fmtCost) tipLines.push(`${uiText(\'费用\', \'Cost\')}: ${fmtCost}`);',
      '      const hasIo = turn.totalInputTokens > 0 || turn.outputTokens > 0;',
      '      return h(\'span\', {',
      '        className: `inline-flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums select-text ${compact ? \'justify-end\' : \'ml-2\'}`,',
      '        \'data-testid\': \'agy-turn-meta\',',
      '        \'data-pt-tip\': tipLines.join(\'\\n\') || undefined',
      '      },',
      '      compact && h(\'span\', { className: \'font-medium\' }, uiText(\'压缩\', \'Compact\')),',
      '      (turn.shortModel || compact) && h(\'span\', {',
      '        className: \'px-1.5 py-0.5 rounded bg-secondary/70 text-secondary-foreground font-medium\',',
      '        style: { fontSize: \'11px\', lineHeight: 1.2 }',
      '      }, turn.shortModel || uiText(\'未知模型\', \'Unknown model\')),',
      '      turn.cacheHitPercent != null && h(\'span\', null, `${uiText(\'缓存\', \'Cache\')} ${turn.cacheHitPercent}%`),',
      '      hasIo && h(\'span\', null, `${uiText(\'输入\', \'In\')} ${tokens(turn.totalInputTokens)} / ${uiText(\'输出\', \'Out\')} ${tokens(turn.outputTokens)}`),',
      '      fmtCost && h(\'span\', null, fmtCost));',
      '    }',
    ].join('\n');

    const replacementComp = [
      '    const turnValueSig = t => t ? JSON.stringify([t.turnNumber, t.status, t.stepIndexStart, t.stepIndexEnd,',
      '      t.durationMs, t.streamingMs, t.completedAtIso, t.toolCalls?.length, t.modelName, t.models, t.shortModel,',
      '      t.newInputTokens, t.cacheReadTokens, t.totalInputTokens, t.outputTokens, t.thinkingTokens, t.responseTokens,',
      '      t.contextUsedTokens, t.contextMaxTokens, t.contextTokens, t.stepCount,',
      '      t.cacheHitPercent, t.requestCount, t.tps, t.costUsd, t.isCompactionTurn, t.compactionCount, t.compactionDurationMs]) : \'\';',
      '    const fmtTmInt = n => Number.isFinite(Number(n)) ? Math.round(Number(n)).toLocaleString(\'en-US\') : \'0\';',
      '    const fmtTmCompact = n => {',
      '      if (n == null || !Number.isFinite(Number(n))) return \'-\';',
      '      const v = Number(n), abs = Math.abs(v);',
      '      if (abs >= 1e9) return `${stripTrailingZero((v / 1e9).toFixed(2))}B`;',
      '      if (abs >= 1e6) return `${stripTrailingZero((v / 1e6).toFixed(abs >= 1e8 ? 0 : abs >= 1e7 ? 1 : 2))}M`;',
      '      if (abs >= 1e3) return `${stripTrailingZero((v / 1e3).toFixed(abs >= 1e5 ? 0 : 1))}k`;',
      '      return String(Math.round(v));',
      '    };',
      '    const fmtTmSpeed = v => {',
      '      const n = Number(v);',
      '      if (!Number.isFinite(n) || n <= 0) return null;',
      '      return n >= 100 ? String(Math.round(n)) : stripTrailingZero(n.toFixed(1));',
      '    };',
      '    const fmtTmSec = ms => {',
      '      const n = Number(ms);',
      '      if (!Number.isFinite(n) || n <= 0) return null;',
      '      return `${(n / 1000).toFixed(1)}s`;',
      '    };',
      '    function ResponseTurnMeta({ turn, contextWindow }) {',
      '      const fmtCost = Number.isFinite(turn?.costUsd) && turn.costUsd >= 0 ? moneyText(turn.costUsd) : \'\';',
      '      if (!turn || (!turn.isCompactionTurn && !fmtCost && !turn.shortModel && !turn.modelName && !turn.totalInputTokens && !turn.outputTokens && turn.cacheHitPercent == null)) return null;',
      '      const compact = turn.isCompactionTurn === true;',
      '      const modelFull = turn.models?.length ? turn.models.join(\' → \') : (turn.modelName || turn.shortModel || \'\');',
      '      if (compact) {',
      '        const tipLines = [uiText(\'上下文压缩\', \'Context compaction\')];',
      '        if (modelFull) tipLines.push(`${uiText(\'模型\', \'Model\')}: ${modelFull}`);',
      '        if (turn.totalInputTokens > 0) tipLines.push(`${uiText(\'总输入\', \'Total input\')}: ${tokens(turn.totalInputTokens)} (${uiText(\'新增\', \'New\')} ${tokens(turn.newInputTokens)} / ${uiText(\'缓存\', \'Cached\')} ${tokens(turn.cacheReadTokens)})`);',
      '        if (turn.cacheHitPercent != null) tipLines.push(`${uiText(\'缓存命中\', \'Cache hit\')}: ${turn.cacheHitPercent}%`);',
      '        if (turn.outputTokens > 0) tipLines.push(`${uiText(\'输出\', \'Output\')}: ${tokens(turn.outputTokens)}`);',
      '        if (turn.compactionCount > 0) tipLines.push(`${uiText(\'请求\', \'Requests\')}: ${turn.compactionCount}${uiText(\' 次\', \'\')}`);',
      '        if (turn.durationMs != null) tipLines.push(uiText(`压缩总耗时：${duration(turn.durationMs)}`, `Compaction duration: ${duration(turn.durationMs)}`));',
      '        if (fmtCost) tipLines.push(`${uiText(\'费用\', \'Cost\')}: ${fmtCost}`);',
      '        const hasIo = turn.totalInputTokens > 0 || turn.outputTokens > 0;',
      '        return h(\'span\', {',
      '          className: \'inline-flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums select-text justify-end\',',
      '          \'data-testid\': \'agy-turn-meta\',',
      '          \'data-pt-tip\': tipLines.join(\'\\n\') || undefined',
      '        },',
      '        h(\'span\', { className: \'font-medium\' }, uiText(\'压缩\', \'Compact\')),',
      '        h(\'span\', { className: \'px-1.5 py-0.5 rounded bg-secondary/70 text-secondary-foreground font-medium\', style: { fontSize: \'11px\', lineHeight: 1.2 } }, turn.shortModel || uiText(\'未知模型\', \'Unknown model\')),',
      '        turn.cacheHitPercent != null && h(\'span\', null, `${uiText(\'缓存\', \'Cache\')} ${turn.cacheHitPercent}%`),',
      '        hasIo && h(\'span\', null, `${uiText(\'输入\', \'In\')} ${tokens(turn.totalInputTokens)} / ${uiText(\'输出\', \'Out\')} ${tokens(turn.outputTokens)}`),',
      '        fmtCost && h(\'span\', null, fmtCost));',
      '      }',
      '      const streamTps = fmtTmSpeed(turn.tps);',
      '      const e2eTps = turn.outputTokens > 0 && turn.durationMs > 0 ? fmtTmSpeed(turn.outputTokens * 1000 / turn.durationMs) : null;',
      '      const streamSec = fmtTmSec(turn.streamingMs);',
      '      const totalSec = fmtTmSec(turn.durationMs);',
      '      const ctxUsed = turn.contextUsedTokens > 0 ? turn.contextUsedTokens : (turn.contextTokens > 0 ? turn.contextTokens : 0);',
      '      const ctxMax = turn.contextMaxTokens > 0 ? turn.contextMaxTokens : (contextWindow?.maxTokens > 0 ? contextWindow.maxTokens : (contextWindow?.reportedMaxTokens > 0 ? contextWindow.reportedMaxTokens : 0));',
      '      const ctxPct = ctxUsed > 0 && ctxMax > 0 && ctxUsed <= ctxMax * 1.1 ? Math.round(ctxUsed / ctxMax * 100) : null;',
      '      const thinkTok = turn.thinkingTokens > 0 ? turn.thinkingTokens : 0;',
      '      const respTok = Number.isFinite(turn.responseTokens) ? Math.max(0, turn.responseTokens) : Math.max(0, (turn.outputTokens || 0) - thinkTok);',
      '      const stepBadge = turn.requestCount > 0 ? turn.requestCount : (turn.stepCount > 0 ? turn.stepCount : 0);',
      '      const inlineParts = [];',
      '      if (modelFull) inlineParts.push(h(\'span\', { key: \'model\', className: \'agy-tm-model\' }, modelFull));',
      '      if (turn.totalInputTokens > 0) inlineParts.push(h(\'span\', { key: \'in\' }, `In ${fmtTmCompact(turn.totalInputTokens)}`));',
      '      if (turn.outputTokens > 0) inlineParts.push(h(\'span\', { key: \'out\' }, `Out ${fmtTmCompact(turn.outputTokens)}`));',
      '      if (turn.cacheHitPercent != null) inlineParts.push(h(\'span\', { key: \'cache\' }, `Cache ${turn.cacheHitPercent}%`));',
      '      if (streamTps) inlineParts.push(h(\'span\', { key: \'tps\' }, `${streamTps} tok/s`));',
      '      else if (e2eTps) inlineParts.push(h(\'span\', { key: \'tps\' }, `${e2eTps} tok/s`));',
      '      const inlineNodes = [];',
      '      inlineParts.forEach((node, idx) => {',
      '        if (idx > 0) inlineNodes.push(h(\'span\', { key: `sep-${idx}`, className: \'agy-tm-sep\', \'aria-hidden\': \'true\' }));',
      '        inlineNodes.push(node);',
      '      });',
      '      const speedValChildren = [];',
      '      if (streamTps) {',
      '        speedValChildren.push(`${streamTps} tok/s`);',
      '        if (e2eTps) speedValChildren.push(h(\'span\', { key: \'e2e\', className: \'agy-tm-sub\' }, ` (${uiText(`端到端 ${e2eTps} tok/s`, `E2E ${e2eTps} tok/s`)})`));',
      '      } else if (e2eTps) {',
      '        speedValChildren.push(`${e2eTps} tok/s`);',
      '      }',
      '      const durText = streamSec && totalSec',
      '        ? uiText(`流式 ${streamSec} / 总计 ${totalSec}`, `Stream ${streamSec} / Total ${totalSec}`)',
      '        : totalSec',
      '          ? uiText(`总计 ${totalSec}`, `Total ${totalSec}`)',
      '          : streamSec',
      '            ? uiText(`流式 ${streamSec}`, `Stream ${streamSec}`)',
      '            : \'\';',
      '      if (speedValChildren.length && durText) speedValChildren.push(h(\'span\', { key: \'dsep\', className: \'agy-tm-sep\', \'aria-hidden\': \'true\' }));',
      '      if (durText) speedValChildren.push(durText);',
      '      const placeCard = event => {',
      '        const el = event.currentTarget;',
      '        if (!el?.getBoundingClientRect) return;',
      '        const rect = el.getBoundingClientRect();',
      '        const card = el.querySelector(\'.agy-tm-card\');',
      '        const cardW = card ? Math.max(card.offsetWidth || 0, 320) : 440;',
      '        const vw = window.innerWidth || 1440;',
      '        el.dataset.agyTmPos = rect.top < 200 ? \'below\' : \'above\';',
      '        const overflowRight = (rect.left + cardW) - (vw - 16);',
      '        const shift = overflowRight > 0 ? -Math.min(overflowRight, Math.max(0, rect.left - 16)) : 0;',
      '        el.style.setProperty(\'--agy-tm-shift\', `${Math.round(shift)}px`);',
      '      };',
      '      return h(\'span\', {',
      '        className: \'agy-tm-wrap\',',
      '        \'data-testid\': \'agy-turn-meta\',',
      '        tabIndex: 0,',
      '        onMouseEnter: placeCard,',
      '        onFocus: placeCard',
      '      },',
      '      h(\'span\', { className: \'agy-tm-line tabular-nums select-text\' }, inlineNodes),',
      '      h(\'div\', { className: \'agy-tm-card tabular-nums\', role: \'tooltip\', \'data-testid\': \'agy-turn-meta-card\' },',
      '        h(\'div\', { className: \'agy-tm-head\' },',
      '          h(\'span\', { className: \'agy-tm-title\' }, modelFull || uiText(\'未知模型\', \'Unknown model\')),',
      '          stepBadge > 0 && h(\'span\', { className: \'agy-tm-badge\' }, uiText(`${stepBadge} 步`, `${stepBadge} ${stepBadge === 1 ? \'step\' : \'steps\'}`))),',
      '        h(\'div\', { className: \'agy-tm-divider\' }),',
      '        h(\'div\', { className: \'agy-tm-rows\' },',
      '          ctxUsed > 0 && h(\'div\', { className: \'agy-tm-row\' },',
      '            h(\'span\', { className: \'agy-tm-label\' }, uiText(\'当前上下文\', \'Current context\')),',
      '            h(\'span\', { className: \'agy-tm-val\' },',
      '              fmtTmInt(ctxUsed),',
      '              ctxMax > 0 && ` / ${fmtTmCompact(ctxMax)}`,',
      '              ctxPct != null && ` (${ctxPct}%)`)),',
      '          turn.outputTokens > 0 && h(\'div\', { className: \'agy-tm-row\' },',
      '            h(\'span\', { className: \'agy-tm-label\' }, uiText(\'本轮输出\', \'Turn output\')),',
      '            h(\'span\', { className: \'agy-tm-val\' },',
      '              fmtTmInt(turn.outputTokens),',
      '              thinkTok > 0 && h(\'span\', { className: \'agy-tm-sub\' }, ` (${uiText(`思考 ${fmtTmInt(thinkTok)} + 正文/工具 ${fmtTmInt(respTok)}`, `Thinking ${fmtTmInt(thinkTok)} + Text/Tools ${fmtTmInt(respTok)}`)})`))),',
      '          turn.totalInputTokens > 0 && h(\'div\', { className: \'agy-tm-row\' },',
      '            h(\'span\', { className: \'agy-tm-label\' }, uiText(\'本轮累计输入\', \'Cumulative input\')),',
      '            h(\'span\', { className: \'agy-tm-val\' },',
      '              uiText(`新增 ${fmtTmInt(turn.newInputTokens || 0)} + 读缓存 ${fmtTmInt(turn.cacheReadTokens || 0)}`, `New ${fmtTmInt(turn.newInputTokens || 0)} + Cache ${fmtTmInt(turn.cacheReadTokens || 0)}`),',
      '              turn.cacheHitPercent != null && h(\'span\', { className: \'agy-tm-sub\' }, ` (${uiText(`命中率 ${turn.cacheHitPercent}%`, `Hit ${turn.cacheHitPercent}%`)})`))),',
      '          speedValChildren.length > 0 && h(\'div\', { className: \'agy-tm-row\' },',
      '            h(\'span\', { className: \'agy-tm-label\' }, uiText(\'速度与耗时\', \'Speed & duration\')),',
      '            h(\'span\', { className: \'agy-tm-val\' }, speedValChildren)))));',
      '    }',
    ].join('\n');

    out = replaceExact(out, targetComp, replacementComp, 'ResponseTurnMeta component');

    out = replaceExact(
      out,
      "kind === 'quota-halo' ? 'agy-quota-halo-root' : kind === 'completion' ? 'block'",
      "kind === 'quota-halo' ? 'agy-quota-halo-root' : kind === 'turn-meta' ? 'agy-tm-host' : kind === 'completion' ? 'block'",
      'renderRoot turn-meta host class'
    );

    const targetMount = [
      '          if (options.turnMeta && actionRow && !turn.isCompactionTurn) {',
      '            const parentFlex = typeof getComputedStyle === \'function\' && actionRow.parentElement && actionRow.nextElementSibling',
      '              ? String(getComputedStyle(actionRow.parentElement)?.display || \'\').includes(\'flex\')',
      '              : false;',
      '            const metaParent = parentFlex ? actionRow.parentElement : actionRow;',
      '            metaKey = footerKey;',
      '            const metaSig = `${turnValueSig(turn)}|${options.language}|${options.tokenUnit || \'compact\'}|${activeCurrencyCode()}|${activeFxRateFor()}`;',
      '            renderRoot(metaKey, metaParent, null, response, h(ResponseTurnMeta, { turn }), \'turn-meta\', metaSig);',
      '          }',
    ].join('\n');

    const replacementMount = [
      '          if (options.turnMeta && actionRow && !turn.isCompactionTurn) {',
      '            const pEl = actionRow.parentElement;',
      '            const pCls = typeof pEl?.className === \'string\' ? pEl.className : \'\';',
      '            let parentFlex = Boolean(pEl && (/(?:^|\\s)(?:inline-)?flex(?:\\s|$)/.test(pCls) || String(pEl.style?.display || \'\').includes(\'flex\'))',
      '              && (/(?:^|\\s)flex-(?:wrap|col)(?:\\s|$)/.test(pCls) || actionRow.nextElementSibling));',
      '            if (!parentFlex && pEl && !pCls && typeof getComputedStyle === \'function\') {',
      '              const parentCs = getComputedStyle(pEl);',
      '              parentFlex = Boolean(parentCs && String(parentCs.display || \'\').includes(\'flex\') && (parentCs.flexWrap === \'wrap\' || parentCs.flexDirection === \'column\' || actionRow.nextElementSibling));',
      '            }',
      '            const metaParent = parentFlex ? pEl : actionRow;',
      '            metaKey = footerKey;',
      '            const metaSig = `${turnValueSig(turn)}|${data.contextWindow?.maxTokens || \'\'}|${data.contextWindow?.reportedMaxTokens || \'\'}|${options.language}|${options.tokenUnit || \'compact\'}|${activeCurrencyCode()}|${activeFxRateFor()}`;',
      '            renderRoot(metaKey, metaParent, null, response, h(ResponseTurnMeta, { turn, contextWindow: data.contextWindow }), \'turn-meta\', metaSig);',
      '          }',
    ].join('\n');

    out = replaceExact(out, targetMount, replacementMount, 'turnMeta mount site');
    dirty = true;
  }

  // 2b. Fix top-left sidebar anchor when host wraps `a[href="/customizations"]` inside a horizontal `group/plugin-row`
  const navAnchorMarker = 'while (navAnchor && navList && navAnchor.parentElement && navAnchor.parentElement !== navList)';
  if (out.includes(navAnchorMarker)) {
    console.log('[pt-patch] lib/native-ui.js sidebar navAnchor already patched.');
  } else {
    const targetNav = [
      '      const customizations = document.querySelector(\'a[href="/customizations"]\');',
      '      const navContainer = customizations ? null : document.querySelector(\'[data-testid="sidebar-navigation-items"]\');',
      '      if (!pageInstalled && panels) pageInstalled = adapter.installPage(Boundary?()=>h(Boundary,{page:true},h(panels.Page)):panels.Page);',
      '      if (customizations && panels) renderRoot(\'management-nav\', customizations.parentElement, customizations.nextSibling, customizations, h(SidebarEntry), \'management\', location.pathname);',
      '      else if (navContainer && panels) renderRoot(\'management-nav\', navContainer, null, navContainer, h(SidebarEntry), \'management\', location.pathname);',
      '      if(!options.enabled)return;',
      '      const mgmtMount = roots.get(\'management-nav\')?.mount;',
      '      const runningParent = mgmtMount?.parentElement || customizations?.parentElement || navContainer || null;',
      '      const runningBefore = mgmtMount?.isConnected ? mgmtMount.nextSibling : (customizations?.nextSibling || null);',
      '      const runningSource = customizations || navContainer || null;',
    ].join('\n');

    const replacementNav = [
      '      const customizations = document.querySelector(\'a[href="/customizations"]\');',
      '      const navList = customizations?.closest?.(\'[data-testid="sidebar-navigation-items"]\') || document.querySelector(\'[data-testid="sidebar-navigation-items"]\');',
      '      let navAnchor = customizations;',
      '      while (navAnchor && navList && navAnchor.parentElement && navAnchor.parentElement !== navList) navAnchor = navAnchor.parentElement;',
      '      const navContainer = navAnchor ? null : navList;',
      '      if (!pageInstalled && panels) pageInstalled = adapter.installPage(Boundary?()=>h(Boundary,{page:true},h(panels.Page)):panels.Page);',
      '      if (navAnchor && panels) renderRoot(\'management-nav\', navAnchor.parentElement, navAnchor.nextSibling, navAnchor, h(SidebarEntry), \'management\', location.pathname);',
      '      else if (navContainer && panels) renderRoot(\'management-nav\', navContainer, null, navContainer, h(SidebarEntry), \'management\', location.pathname);',
      '      if(!options.enabled)return;',
      '      const mgmtMount = roots.get(\'management-nav\')?.mount;',
      '      const runningParent = mgmtMount?.parentElement || navAnchor?.parentElement || navContainer || null;',
      '      const runningBefore = mgmtMount?.isConnected ? mgmtMount.nextSibling : (navAnchor?.nextSibling || null);',
      '      const runningSource = navAnchor || navContainer || null;',
    ].join('\n');

    out = replaceExact(out, targetNav, replacementNav, 'sidebar navAnchor flex-col fix');
    dirty = true;
  }

  // 2c. Fast conversation switching in native-ui.js (remove :has() on conversation-view, async onResolved, zero-reflow checks & overview cache)
  const fastSwitchUiMarker = 'let lastResolvedOvPanel = null, lastResolvedOvHost = null';
  if (out.includes(fastSwitchUiMarker)) {
    // Self-heal earlier fast-switch installs that short-circuited `.invisible` before getComputedStyle()
    const buggyInvisibleLine = "      if (!inlineVis && (el.classList?.contains?.('invisible') || (clsStr && /(?:^|\\s)invisible(?:\\s|$)/.test(clsStr)))) return true;\n";
    if (out.includes(buggyInvisibleLine)) {
      out = out.replace(buggyInvisibleLine, '').replace(
        "      if (visibility === 'hidden' || visibility === 'collapse' || display === 'none') return true;\n",
        "      if (visibility === 'hidden' || visibility === 'collapse' || display === 'none') return true;\n      if (!visibility && (el.classList?.contains?.('invisible') || (clsStr && /(?:^|\\s)invisible(?:\\s|$)/.test(clsStr)))) return true;\n"
      );
      dirty = true;
      console.log('[pt-patch] Healed lib/native-ui.js isElementVisuallyHidden .invisible check.');
    } else {
      console.log('[pt-patch] lib/native-ui.js fast-switch patches already applied.');
    }
  } else {
    const oldHasRule = '      html[data-agy-keep-outline] :is([data-testid="overview-panel-host"],[data-testid="conversation-view"]):has([data-testid="conversation-navigator"].invisible){--conversation-nav-reserve:2rem}';
    if (out.includes(oldHasRule)) {
      out = out.replace(
        oldHasRule,
        [
          '      html[data-agy-keep-outline] [data-testid="overview-panel-host"][data-agy-nav-hidden="1"],',
          '      html[data-agy-keep-outline] [data-testid="conversation-view"][data-agy-nav-hidden="1"]{--conversation-nav-reserve:2rem}',
        ].join('\n')
      );
    }

    const oldVis = [
      '    const isElementVisuallyHidden = el => {',
      '      if (!el || el.isConnected === false) return true;',
      "      if (el.hidden === true || el.hasAttribute?.('hidden') === true) return true;",
      '      let style = null;',
      '      try {',
      "        style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;",
      '      } catch {}',
      "      const visibility = style?.visibility || el.style?.visibility || '';",
      "      const display = style?.display || el.style?.display || '';",
      "      const rawOpacity = (style?.opacity !== undefined && style.opacity !== '') ? style.opacity : el.style?.opacity;",
      "      if (visibility === 'hidden' || visibility === 'collapse' || display === 'none') return true;",
      "      if (!visibility && (el.classList?.contains?.('invisible') || (typeof el.className === 'string' && /(?:^|\\s)invisible(?:\\s|$)/.test(el.className)))) return true;",
      "      if (!display && (el.classList?.contains?.('hidden') || (typeof el.className === 'string' && /(?:^|\\s)hidden(?:\\s|$)/.test(el.className)))) return true;",
      "      if (rawOpacity !== undefined && rawOpacity !== null && String(rawOpacity).trim() !== '' && Number(rawOpacity) === 0) return true;",
      "      if (display !== 'contents' && typeof el.getBoundingClientRect === 'function') {",
      '        try {',
      '          const rect = el.getBoundingClientRect();',
      '          if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height) && (rect.width === 0 || rect.height === 0)) {',
      '            return true;',
      '          }',
      '        } catch {}',
      '      }',
      '      return false;',
      '    };',
    ].join('\n');
    if (out.includes(oldVis)) {
      out = out.replace(
        oldVis,
        [
          '    const isElementVisuallyHidden = el => {',
          '      if (!el || el.isConnected === false) return true;',
          "      if (el.hidden === true || el.hasAttribute?.('hidden') === true) return true;",
          "      const inlineVis = el.style?.visibility || '';",
          "      const inlineDisp = el.style?.display || '';",
          '      const inlineOp = el.style?.opacity;',
          "      if (inlineVis === 'hidden' || inlineVis === 'collapse' || inlineDisp === 'none') return true;",
          "      if (inlineOp !== undefined && inlineOp !== null && String(inlineOp).trim() !== '' && Number(inlineOp) === 0) return true;",
          "      const clsStr = typeof el.className === 'string' ? el.className : '';",
          "      if (!inlineDisp && (el.classList?.contains?.('hidden') || (clsStr && /(?:^|\\s)hidden(?:\\s|$)/.test(clsStr)))) return true;",
          '      let style = null;',
          '      try {',
          "        style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;",
          '      } catch {}',
          '      const visibility = style?.visibility || inlineVis;',
          '      const display = style?.display || inlineDisp;',
          "      const rawOpacity = (style?.opacity !== undefined && style.opacity !== '') ? style.opacity : inlineOp;",
          "      if (visibility === 'hidden' || visibility === 'collapse' || display === 'none') return true;",
          "      if (!visibility && (el.classList?.contains?.('invisible') || (clsStr && /(?:^|\\s)invisible(?:\\s|$)/.test(clsStr)))) return true;",
          "      if (rawOpacity !== undefined && rawOpacity !== null && String(rawOpacity).trim() !== '' && Number(rawOpacity) === 0) return true;",
          "      if (display !== 'contents' && typeof el.getBoundingClientRect === 'function') {",
          '        try {',
          '          const rect = el.getBoundingClientRect();',
          '          if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height) && (rect.width === 0 || rect.height === 0)) {',
          '            return true;',
          '          }',
          '        } catch {}',
          '      }',
          '      return false;',
          '    };',
        ].join('\n')
      );
    }

    const oldResolved = [
      "    const stopResolvedNavigation=adapter.router?.()?.subscribe?.('onResolved',()=>{",
      '      const id=currentId();',
      '      if(id&&stateCache.has(id)){state=stateCache.get(id);lastId=id;}',
      '      mount();',
      '      void refresh();',
      '    });',
    ].join('\n');
    if (out.includes(oldResolved)) {
      out = out.replace(oldResolved, oldResolved.replace('      mount();', '      scheduleMount(0);'));
    }

    const oldOvHead = [
      '    function resolveOverviewHost(panel) {',
      '      const marks = [];',
      '      const mark = (node, attr) => marks.push([node, `data-agy-ov-${attr}`]);',
      '      const customize = \'[data-testid="overview-panel-customize-trigger"]\';',
      '      const row = \'[data-testid^="overview-panel-row-"], [data-testid="subagent-group-collapsible"]\';',
      '      const handle = \'[role="separator"], [data-testid*="sash"], [data-testid*="resize-handle"], [data-testid*="drag-handle"]\';',
      '      const trigger = panel?.querySelector?.(customize);',
      '      const rows = [...(panel?.querySelectorAll?.(row) || [])];',
      "      const computed = el => typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;",
      '      let contentHost = panel;',
      '      let floating = null;',
      '      if (panel) {',
      '        // Use native overflow intent, not current scrollHeight, so a short list uses the same host.',
      '        const isNativeScroll = node => !(trigger && node.contains?.(trigger)) && !node.querySelector?.(handle)',
      "          && (/^(auto|scroll|overlay)$/.test(computed(node)?.overflowY || '')",
      "            || /(?:^|\\s)overflow(?:-y)?-(?:auto|scroll)(?:\\s|$)/.test(node.className || ''));",
      '        let toolbar = null;',
      '        if (rows.length) {',
      '          for (let node = rows[0].parentElement; node && node !== panel; node = node.parentElement) {',
      '            if (rows.every(item => node.contains?.(item)) && isNativeScroll(node)) contentHost = node;',
      '          }',
      '        } else {',
    ].join('\n');
    if (out.includes(oldOvHead)) {
      out = out.replace(
        oldOvHead,
        [
          '    let lastResolvedOvPanel = null, lastResolvedOvHost = null, lastResolvedOvRowCount = -1, lastResolvedOvFloating = false;',
          '    function resolveOverviewHost(panel) {',
          '      const customize = \'[data-testid="overview-panel-customize-trigger"]\';',
          '      const row = \'[data-testid^="overview-panel-row-"], [data-testid="subagent-group-collapsible"]\';',
          '      const handle = \'[role="separator"], [data-testid*="sash"], [data-testid*="resize-handle"], [data-testid*="drag-handle"]\';',
          '      if (panel && panel === lastResolvedOvPanel && panel.isConnected && lastResolvedOvHost?.isConnected) {',
          '        const curRowCount = panel.querySelectorAll?.(row)?.length ?? 0;',
          '        if (curRowCount === lastResolvedOvRowCount) {',
          '          if (lastResolvedOvFloating) updateOverviewLimit();',
          '          return { panel, contentHost: lastResolvedOvHost };',
          '        }',
          '      }',
          '      const marks = [];',
          '      const mark = (node, attr) => marks.push([node, `data-agy-ov-${attr}`]);',
          '      const trigger = panel?.querySelector?.(customize);',
          '      const rows = [...(panel?.querySelectorAll?.(row) || [])];',
          "      const computed = el => typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;",
          '      let contentHost = panel;',
          '      let floating = null;',
          '      if (panel) {',
          '        // Use native overflow intent, not current scrollHeight, so a short list uses the same host.',
          '        // Pass 1 checks zero-reflow Tailwind overflow classes & inline styles before ever calling getComputedStyle().',
          '        const hasScrollClassOrInline = node => !(trigger && node.contains?.(trigger)) && !node.querySelector?.(handle)',
          "          && (/(?:^|\\s)overflow(?:-y)?-(?:auto|scroll)(?:\\s|$)/.test(node.className || '')",
          "            || /^(auto|scroll|overlay)$/.test(node.style?.overflowY || ''));",
          '        const isNativeScroll = node => hasScrollClassOrInline(node)',
          '          || (!(trigger && node.contains?.(trigger)) && !node.querySelector?.(handle)',
          "            && /^(auto|scroll|overlay)$/.test(computed(node)?.overflowY || ''));",
          '        let toolbar = null;',
          '        if (rows.length) {',
          '          let foundByClass = false;',
          '          for (let node = rows[0].parentElement; node && node !== panel; node = node.parentElement) {',
          '            if (rows.every(item => node.contains?.(item)) && hasScrollClassOrInline(node)) { contentHost = node; foundByClass = true; }',
          '          }',
          '          if (!foundByClass) {',
          '            for (let node = rows[0].parentElement; node && node !== panel; node = node.parentElement) {',
          '              if (rows.every(item => node.contains?.(item)) && isNativeScroll(node)) contentHost = node;',
          '            }',
          '          }',
          '        } else {',
        ].join('\n')
      );
    }

    const oldOvTail = [
      '        for (let node = contentHost.parentElement; node && (panel.contains?.(node) ||',
      '          (overlayHost || dockHost)?.contains?.(node)); node = node.parentElement) {',
      '          const css = computed(node);',
      "          if ((css?.display?.includes('flex') && css.flexDirection?.startsWith('column')) ||",
      "              /(?:^|\\s)flex-col(?:\\s|$)/.test(node.className || '')) mark(node, 'flex');",
      '        }',
      '      }',
      '      for (const [node, attr] of overviewLayoutMarks) {',
      '        if (!marks.some(([next, name]) => next === node && name === attr)) node.removeAttribute?.(attr);',
      '      }',
      "      for (const [node, attr] of marks) if (!node.hasAttribute?.(attr)) node.setAttribute?.(attr, '');",
      '      overviewLayoutMarks = marks;',
      "      if (floatingOverview !== floating) floatingOverview?.style?.removeProperty?.('--pt-ov-top');",
      '      floatingOverview = floating;',
      '      updateOverviewLimit();',
      '      return { panel, contentHost };',
      '    }',
    ].join('\n');
    if (out.includes(oldOvTail)) {
      out = out.replace(
        oldOvTail,
        [
          '        for (let node = contentHost.parentElement; node && (panel.contains?.(node) ||',
          '          (overlayHost || dockHost)?.contains?.(node)); node = node.parentElement) {',
          "          const nCls = typeof node.className === 'string' ? node.className : '';",
          "          if (/(?:^|\\s)flex-col(?:\\s|$)/.test(nCls)) { mark(node, 'flex'); continue; }",
          '          if (nCls && !/(?:^|\\s)(?:inline-)?flex(?:\\s|$)/.test(nCls)) continue;',
          '          if (/(?:^|\\s)flex-row(?:\\s|$)/.test(nCls)) continue;',
          '          const css = computed(node);',
          "          if (css?.display?.includes('flex') && css.flexDirection?.startsWith('column')) mark(node, 'flex');",
          '        }',
          '      }',
          '      for (const [node, attr] of overviewLayoutMarks) {',
          '        if (!marks.some(([next, name]) => next === node && name === attr)) node.removeAttribute?.(attr);',
          '      }',
          "      for (const [node, attr] of marks) if (!node.hasAttribute?.(attr)) node.setAttribute?.(attr, '');",
          '      overviewLayoutMarks = marks;',
          "      if (floatingOverview !== floating) floatingOverview?.style?.removeProperty?.('--pt-ov-top');",
          '      floatingOverview = floating;',
          '      lastResolvedOvPanel = panel || null;',
          '      lastResolvedOvHost = contentHost || null;',
          '      lastResolvedOvRowCount = panel ? rows.length : -1;',
          '      lastResolvedOvFloating = Boolean(floating);',
          '      if (floating) updateOverviewLimit();',
          '      return { panel, contentHost };',
          '    }',
        ].join('\n')
      );
    }

    out = out.replace(
      "while (anchor.parentElement && getComputedStyle(anchor.parentElement).display !== 'flex') anchor = anchor.parentElement;",
      "while (anchor.parentElement && !/(?:^|\\s)(?:inline-)?flex(?:\\s|$)/.test(anchor.parentElement.className || '') && getComputedStyle(anchor.parentElement).display !== 'flex') anchor = anchor.parentElement;"
    );
    out = out.replace(
      "for (const card of document.querySelectorAll('.surface-composer-card')) {",
      "for (const card of (typeof document.getElementsByClassName === 'function' ? [...document.getElementsByClassName('surface-composer-card')] : document.querySelectorAll('.surface-composer-card'))) {"
    );

    const oldNavVis = [
      '      const view = document.querySelector(\'[data-testid="conversation-view"]\');',
      '      const nativeOutline = view?.querySelector?.(\'[data-testid="conversation-navigator"]\') || null;',
      '      syncOutlineAttrObserver(nativeOutline, view);',
      '      const nativeOutlineVisible = Boolean(nativeOutline && !isElementVisuallyHidden(nativeOutline));',
    ].join('\n');
    if (out.includes(oldNavVis)) {
      out = out.replace(
        oldNavVis,
        [
          '      const view = document.querySelector(\'[data-testid="conversation-view"]\');',
          '      const nativeOutline = view?.querySelector?.(\'[data-testid="conversation-navigator"]\') || null;',
          '      syncOutlineAttrObserver(nativeOutline, view);',
          "      const navHasInvisible = Boolean(nativeOutline && (nativeOutline.classList?.contains?.('invisible') || (typeof nativeOutline.className === 'string' && /(?:^|\\s)invisible(?:\\s|$)/.test(nativeOutline.className))));",
          '      if (view) {',
          "        if (navHasInvisible) { if (view.getAttribute?.('data-agy-nav-hidden') !== '1') view.setAttribute?.('data-agy-nav-hidden', '1'); }",
          "        else if (view.hasAttribute?.('data-agy-nav-hidden')) view.removeAttribute?.('data-agy-nav-hidden');",
          '        const ovHost = view.closest?.(\'[data-testid="overview-panel-host"]\') || document.querySelector(\'[data-testid="overview-panel-host"]\');',
          '        if (ovHost) {',
          "          if (navHasInvisible) { if (ovHost.getAttribute?.('data-agy-nav-hidden') !== '1') ovHost.setAttribute?.('data-agy-nav-hidden', '1'); }",
          "          else if (ovHost.hasAttribute?.('data-agy-nav-hidden')) ovHost.removeAttribute?.('data-agy-nav-hidden');",
          '        }',
          '      }',
          '      const nativeOutlineVisible = Boolean(nativeOutline && !isElementVisuallyHidden(nativeOutline));',
        ].join('\n')
      );
    }

    const oldTurnMetaGcs = [
      '          if (options.turnMeta && actionRow && !turn.isCompactionTurn) {',
      "            const parentCs = typeof getComputedStyle === 'function' && actionRow.parentElement ? getComputedStyle(actionRow.parentElement) : null;",
      "            const parentFlex = Boolean(parentCs && String(parentCs.display || '').includes('flex') && (parentCs.flexWrap === 'wrap' || parentCs.flexDirection === 'column' || actionRow.nextElementSibling));",
      '            const metaParent = parentFlex ? actionRow.parentElement : actionRow;',
    ].join('\n');
    if (out.includes(oldTurnMetaGcs)) {
      out = out.replace(
        oldTurnMetaGcs,
        [
          '          if (options.turnMeta && actionRow && !turn.isCompactionTurn) {',
          '            const pEl = actionRow.parentElement;',
          "            const pCls = typeof pEl?.className === 'string' ? pEl.className : '';",
          "            let parentFlex = Boolean(pEl && (/(?:^|\\s)(?:inline-)?flex(?:\\s|$)/.test(pCls) || String(pEl.style?.display || '').includes('flex'))",
          '              && (/(?:^|\\s)flex-(?:wrap|col)(?:\\s|$)/.test(pCls) || actionRow.nextElementSibling));',
          "            if (!parentFlex && pEl && !pCls && typeof getComputedStyle === 'function') {",
          '              const parentCs = getComputedStyle(pEl);',
          "              parentFlex = Boolean(parentCs && String(parentCs.display || '').includes('flex') && (parentCs.flexWrap === 'wrap' || parentCs.flexDirection === 'column' || actionRow.nextElementSibling));",
          '            }',
          '            const metaParent = parentFlex ? pEl : actionRow;',
        ].join('\n')
      );
    }

    dirty = true;
  }

  // 2c-2. Eliminate .agy-composer-footer:has() subtree invalidation, guard clearViewportProps on Windows,
  // and skip isElementVisuallyHidden forced reflow while outlineGracePending is active
  const footerAttrMarker = '.agy-composer-footer[data-agy-has-ring="1"]';
  if (out.includes(footerAttrMarker)) {
    console.log('[pt-patch] lib/native-ui.js composer-footer attribute & outline-grace optimization already patched.');
  } else {
    out = replaceExact(
      out,
      '      .agy-composer-footer:has([data-agy-powertools-root="ring"],[data-agy-powertools-root="subagent-composer"]) > :first-child{overflow:hidden}',
      '      .agy-composer-footer[data-agy-has-ring="1"] > :first-child{overflow:hidden}',
      'composer-footer replace :has() with data attribute'
    );
    out = replaceExact(
      out,
      [
        '    const clearViewportProps = docEl => {',
        "      docEl.removeAttribute?.('data-agy-linux-viewport');",
        "      docEl.style?.removeProperty?.('--agy-viewport-width');",
        "      docEl.style?.removeProperty?.('--agy-viewport-height');",
        "      docEl.style?.removeProperty?.('--agy-viewport-excess-w');",
        "      docEl.style?.removeProperty?.('--agy-viewport-excess-h');",
        '    };',
      ].join('\n'),
      [
        '    const clearViewportProps = docEl => {',
        "      if (!docEl?.hasAttribute?.('data-agy-linux-viewport') && !docEl?.style?.getPropertyValue?.('--agy-viewport-width')) return;",
        "      docEl.removeAttribute?.('data-agy-linux-viewport');",
        "      docEl.style?.removeProperty?.('--agy-viewport-width');",
        "      docEl.style?.removeProperty?.('--agy-viewport-height');",
        "      docEl.style?.removeProperty?.('--agy-viewport-excess-w');",
        "      docEl.style?.removeProperty?.('--agy-viewport-excess-h');",
        '    };',
      ].join('\n'),
      'clearViewportProps Windows no-op guard'
    );
    out = replaceExact(
      out,
      [
        '        parent.insertBefore(mount, before || null);',
        '        entry = { root: ReactDOM.createRoot(mount), mount, parent, source, kind, sig: undefined };',
      ].join('\n'),
      [
        '        parent.insertBefore(mount, before || null);',
        "        if (kind === 'ring' || kind === 'subagent-composer') {",
        "          const footerEl = parent?.closest?.('.agy-composer-footer');",
        "          if (footerEl && footerEl.getAttribute?.('data-agy-has-ring') !== '1') footerEl.setAttribute?.('data-agy-has-ring', '1');",
        '        }',
        '        entry = { root: ReactDOM.createRoot(mount), mount, parent, source, kind, sig: undefined };',
      ].join('\n'),
      'renderRoot stamp data-agy-has-ring on composer footer'
    );
    out = replaceExact(
      out,
      [
        '      const nativeOutlineVisible = Boolean(nativeOutline && !isElementVisuallyHidden(nativeOutline));',
        '      if (nativeOutlineVisible) {',
        '        clearOutlineGraceTimer();',
        '        outlineReadyAt = 0;',
        '      }',
        '      const outlineGracePending = Boolean(outlineReadyAt && Date.now() < outlineReadyAt);',
      ].join('\n'),
      [
        '      const outlineGracePending = Boolean(outlineReadyAt && Date.now() < outlineReadyAt);',
        '      const nativeOutlineVisible = Boolean(nativeOutline && (outlineGracePending || !isElementVisuallyHidden(nativeOutline)));',
        '      if (nativeOutlineVisible && !outlineGracePending) {',
        '        clearOutlineGraceTimer();',
        '        outlineReadyAt = 0;',
        '      }',
      ].join('\n'),
      'skip isElementVisuallyHidden forced reflow during outlineGracePending'
    );
    dirty = true;
  }

  if (dirty) {
    if (dryRun) {
      console.log('[dry-run] Would patch lib/native-ui.js');
    } else {
      writeWithEol(uiPath, out, eol);
      uiChanged = true;
      console.log('[pt-patch] Patched lib/native-ui.js.');
    }
  }
}

// 2d. Patch lib/native-sidebar-monitor.js (zero-reflow spinner detection + O(1) sidebar row lookup)
let sidebarChanged = false;
{
  const { text, eol } = readNormalized(sidebarMonitorPath);
  const marker = 'function isSmallSpinnerFootprint(el)';
  if (text.includes(marker)) {
    console.log('[pt-patch] lib/native-sidebar-monitor.js already patched.');
  } else {
    let out = text;
    const oldFindSpinners = [
      '  function findNativeSpinners(row) {',
      "    if (!row || typeof row.querySelectorAll !== 'function') return [];",
      "    const candidates = [...row.querySelectorAll('*')];",
      '    const matches = [];',
      '    const hasRelatedMatch = el => matches.some(m => m === el || m.contains?.(el) || el.contains?.(m));',
      '    for (let i = candidates.length - 1; i >= 0; i--) {',
      '      const el = candidates[i];',
      '      if (!el || el === row) continue;',
      "      if (el.closest?.('[data-agy-powertools-root]')) continue;",
      '      const nearestRowContainer = el.closest?.(\'.agy-sidebar-row,[data-testid="subagent-node"]\');',
      '      if (nearestRowContainer && nearestRowContainer !== row) continue;',
      '      if (isInteractiveEl(el, row)) continue;',
      '      if (hasRelatedMatch(el)) continue;',
      "      const tag = String(el.tagName || '').toUpperCase();",
      "      if (tag === 'A' || tag === 'PATH' || tag === 'CIRCLE' || tag === 'RECT' || tag === 'G' || tag === 'DEFS') continue;",
      "      if (el.querySelector?.('button,[role=\"button\"],a[href]')) continue;",
      "      const text = String(el.textContent || '').trim();",
      '      if (text) continue;',
      '',
      '      // Case 1: SVG with 4+ dot primitives (2x2 dot spinner)',
      "      if (tag === 'SVG') {",
      "        const dots = el.querySelectorAll?.('circle,rect,ellipse') || [];",
      '        if (dots.length >= 4) {',
      '          const rect = el.getBoundingClientRect?.();',
      '          if (!rect || (rect.width <= 32 && rect.height <= 32)) {',
      '            matches.push(el);',
      '            continue;',
      '          }',
      '        }',
      '      } else {',
      '        // Case 2: 2x2 HTML dot grid container (4 empty dot children, small footprint)',
      '        const kids = el.children ? [...el.children] : [];',
      "        if (kids.length === 4 && kids.every(k => !String(k.textContent || '').trim() && !isInteractiveEl(k, row))) {",
      '          const rect = el.getBoundingClientRect?.();',
      '          if (!rect || (rect.width <= 32 && rect.height <= 32)) {',
      '            matches.push(el);',
      '            continue;',
      '          }',
      '        }',
      '      }',
      '',
      '      // Case 3: Explicit spinner/running/loading testid or aria-label with empty text',
      "      const cls = typeof el.className === 'string'",
      '        ? el.className',
      "        : String(el.className?.baseVal || el.getAttribute?.('class') || '');",
      "      const marker = `${el.getAttribute?.('data-testid') || ''} ${el.getAttribute?.('aria-label') || ''} ${cls}`;",
      '      if (/(?:dot[-_ ]?spinner|loading[-_ ]?dots|running[-_ ]?indicator|status[-_ ]?spinner|four[-_ ]?dots)/i.test(marker)) {',
      '        const rect = el.getBoundingClientRect?.();',
      '        if (!rect || (rect.width <= 32 && rect.height <= 32)) {',
      '          matches.push(el);',
      '        }',
      '      }',
      '    }',
      '    return matches;',
      '  }',
    ].join('\n');
    out = replaceExact(
      out,
      oldFindSpinners,
      [
        '  function isSmallSpinnerFootprint(el) {',
        '    if (!el) return true;',
        "    const sw = parseFloat(el.style?.width || el.getAttribute?.('width') || '');",
        "    const sh = parseFloat(el.style?.height || el.getAttribute?.('height') || '');",
        '    if (Number.isFinite(sw) && Number.isFinite(sh)) return sw <= 32 && sh <= 32;',
        "    const cls = typeof el.className === 'string'",
        '      ? el.className',
        "      : String(el.className?.baseVal || el.getAttribute?.('class') || '');",
        '    if (/(?:^|\\s)(?:size|w)-[1-7](?:\\.5)?(?:\\s|$)/.test(cls)) return true;',
        '    const rect = el.getBoundingClientRect?.();',
        '    return !rect || (rect.width <= 32 && rect.height <= 32);',
        '  }',
        '',
        '  function findNativeSpinners(row) {',
        "    if (!row || typeof row.querySelectorAll !== 'function') return [];",
        '    const fastHits = row.querySelectorAll(\'[data-testid="status-loading-spinner"], [data-agy-sb-native-spinner="true"]\');',
        '    if (fastHits && fastHits.length) {',
        '      const fastMatches = [];',
        '      for (const el of fastHits) {',
        "        if (!el || el === row || el.closest?.('[data-agy-powertools-root]')) continue;",
        '        const nearestRow = el.closest?.(\'.agy-sidebar-row,[data-testid="subagent-node"]\');',
        '        if (nearestRow && nearestRow !== row) continue;',
        '        if (isInteractiveEl(el, row)) continue;',
        '        fastMatches.push(el);',
        '      }',
        '      if (fastMatches.length) return fastMatches;',
        '    }',
        "    const candidates = [...row.querySelectorAll('*')];",
        '    const matches = [];',
        '    const hasRelatedMatch = el => matches.some(m => m === el || m.contains?.(el) || el.contains?.(m));',
        '    for (let i = candidates.length - 1; i >= 0; i--) {',
        '      const el = candidates[i];',
        '      if (!el || el === row) continue;',
        "      if (el.closest?.('[data-agy-powertools-root]')) continue;",
        '      const nearestRowContainer = el.closest?.(\'.agy-sidebar-row,[data-testid="subagent-node"]\');',
        '      if (nearestRowContainer && nearestRowContainer !== row) continue;',
        '      if (isInteractiveEl(el, row)) continue;',
        '      if (hasRelatedMatch(el)) continue;',
        "      const tag = String(el.tagName || '').toUpperCase();",
        "      if (tag === 'A' || tag === 'PATH' || tag === 'CIRCLE' || tag === 'RECT' || tag === 'G' || tag === 'DEFS') continue;",
        "      if (el.querySelector?.('button,[role=\"button\"],a[href]')) continue;",
        "      const text = String(el.textContent || '').trim();",
        '      if (text) continue;',
        "      if (tag === 'SVG') {",
        "        const dots = el.querySelectorAll?.('circle,rect,ellipse') || [];",
        '        if (dots.length >= 4 && isSmallSpinnerFootprint(el)) { matches.push(el); continue; }',
        '      } else {',
        '        const kids = el.children ? [...el.children] : [];',
        "        if (kids.length === 4 && kids.every(k => !String(k.textContent || '').trim() && !isInteractiveEl(k, row)) && isSmallSpinnerFootprint(el)) { matches.push(el); continue; }",
        '      }',
        "      const cls = typeof el.className === 'string' ? el.className : String(el.className?.baseVal || el.getAttribute?.('class') || '');",
        "      const marker = `${el.getAttribute?.('data-testid') || ''} ${el.getAttribute?.('aria-label') || ''} ${cls}`;",
        '      if (/(?:dot[-_ ]?spinner|loading[-_ ]?dots|running[-_ ]?indicator|status[-_ ]?spinner|four[-_ ]?dots)/i.test(marker) && isSmallSpinnerFootprint(el)) matches.push(el);',
        '    }',
        '    return matches;',
        '  }',
      ].join('\n'),
      'sidebar-monitor findNativeSpinners zero-reflow'
    );

    out = replaceExact(
      out,
      [
        '    function applyRowDecoration(row, status, hideSpinner) {',
        '      if (!row) return;',
        '      if (row.dataset) {',
        "        row.dataset.agySbRunning = 'true';",
        "        row.dataset.agySbState = status || 'running';",
        '      }',
        "      row.setAttribute?.('data-agy-sb-running', 'true');",
        "      row.setAttribute?.('data-agy-sb-state', status || 'running');",
      ].join('\n'),
      [
        '    function applyRowDecoration(row, status, hideSpinner) {',
        '      if (!row) return;',
        "      const nextState = status || 'running';",
        "      if (row.getAttribute?.('data-agy-sb-running') !== 'true') {",
        "        if (row.dataset) row.dataset.agySbRunning = 'true';",
        "        row.setAttribute?.('data-agy-sb-running', 'true');",
        '      }',
        "      if (row.getAttribute?.('data-agy-sb-state') !== nextState) {",
        '        if (row.dataset) row.dataset.agySbState = nextState;',
        "        row.setAttribute?.('data-agy-sb-state', nextState);",
        '      }',
      ].join('\n'),
      'sidebar-monitor guarded applyRowDecoration'
    );

    out = replaceExact(
      out,
      [
        "      const rows = typeof doc.querySelectorAll === 'function' ? [...doc.querySelectorAll('.agy-sidebar-row')] : [];",
        '      const subagentNodes = typeof doc.querySelectorAll === \'function\' ? [...doc.querySelectorAll(\'[data-testid="subagent-node"]\')] : [];',
      ].join('\n'),
      [
        "      const rows = typeof doc.getElementsByClassName === 'function'",
        "        ? [...doc.getElementsByClassName('agy-sidebar-row')]",
        "        : (typeof doc.querySelectorAll === 'function' ? [...doc.querySelectorAll('.agy-sidebar-row')] : []);",
        '      let subagentNodes = [];',
        "      if (typeof doc.querySelectorAll === 'function') {",
        '        const sbScope = rows[0]?.closest?.(\'[data-testid="sidebar"], aside, nav, [data-testid="sidebar-split"] > div\') || null;',
        '        const ovScope = doc.querySelector?.(\'[data-testid="overview-panel"]\') || null;',
        '        if (sbScope || ovScope) {',
        '          const seenSub = new Set();',
        '          for (const sc of [sbScope, ovScope]) {',
        '            if (!sc) continue;',
        '            for (const n of sc.querySelectorAll(\'[data-testid="subagent-node"]\')) {',
        '              if (!seenSub.has(n)) { seenSub.add(n); subagentNodes.push(n); }',
        '            }',
        '          }',
        '        } else {',
        '          subagentNodes = [...doc.querySelectorAll(\'[data-testid="subagent-node"]\')];',
        '        }',
        '      }',
      ].join('\n'),
      'sidebar-monitor O(1) rows & scoped subagentNodes'
    );

    if (dryRun) {
      console.log('[dry-run] Would patch lib/native-sidebar-monitor.js');
    } else {
      writeWithEol(sidebarMonitorPath, out, eol);
      sidebarChanged = true;
      console.log('[pt-patch] Patched lib/native-sidebar-monitor.js.');
    }
  }
}

// 2e. Patch lib/native-i18n.js (TreeWalker FILTER_REJECT pruning for KaTeX/markdown/SVG/hardExcluded subtrees)
let i18nChanged = false;
{
  const { text, eol } = readNormalized(i18nPath);
  const marker = 'NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT';
  if (text.includes(marker)) {
    console.log('[pt-patch] lib/native-i18n.js already patched.');
  } else {
    const out = replaceExact(
      text,
      [
        '    function scan(root){',
        '      if(disposed||!root)return;',
        '      if(root.nodeType===3){textNode(root);return;}',
        '      if(root.nodeType!==1&&root.nodeType!==9)return;',
        '      if(root.nodeType===1)attributes(root);',
        '      if (root.nodeType===1 && root.closest(excluded)) {',
        '        if (root.closest(hardExcluded)) return;',
        '        if (!root.closest(menuRoles)) {',
        '          for (const menu of root.querySelectorAll?.(menuRoles) || []) {',
        '            if (!menu.parentElement?.closest?.(menuRoles)) scan(menu);',
        '          }',
        '          return;',
        '        }',
        '      }',
        '      const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;',
        '      while((node=walker.nextNode()))textNode(node);',
        "      for(const el of root.querySelectorAll?.('[placeholder],[title]')||[])attributes(el);",
        '    }',
      ].join('\n'),
      [
        '    function scan(root){',
        '      if(disposed||!root)return;',
        '      if(root.nodeType===3){textNode(root);return;}',
        '      if(root.nodeType!==1&&root.nodeType!==9)return;',
        '      if(root.nodeType===1){',
        "        if(root.matches?.(hardExcluded)||root.tagName==='SVG'||root.classList?.contains?.('katex'))return;",
        '        attributes(root);',
        '        if(root.closest(excluded)){',
        '          if(root.closest(hardExcluded))return;',
        '          if(!root.closest(menuRoles)){',
        '            for(const menu of root.querySelectorAll?.(menuRoles)||[]){',
        '              if(!menu.parentElement?.closest?.(menuRoles))scan(menu);',
        '            }',
        '            return;',
        '          }',
        '        }',
        '      }',
        '      const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{',
        '        acceptNode(n){',
        '          if(n.nodeType===3)return NodeFilter.FILTER_ACCEPT;',
        "          if(n.tagName==='SVG'||n.classList?.contains?.('katex')||n.matches?.(hardExcluded))return NodeFilter.FILTER_REJECT;",
        '          if(n.matches?.(responseBody)){',
        '            if(n.querySelector?.(menuRoles))return NodeFilter.FILTER_SKIP;',
        '            return NodeFilter.FILTER_REJECT;',
        '          }',
        '          return NodeFilter.FILTER_SKIP;',
        '        }',
        '      });',
        '      let node;',
        '      while((node=walker.nextNode()))textNode(node);',
        "      for(const el of root.querySelectorAll?.('[placeholder],[title]')||[])attributes(el);",
        '    }',
      ].join('\n'),
      'native-i18n TreeWalker FILTER_REJECT subtree pruning'
    );
    if (dryRun) {
      console.log('[dry-run] Would patch lib/native-i18n.js');
    } else {
      writeWithEol(i18nPath, out, eol);
      i18nChanged = true;
      console.log('[pt-patch] Patched lib/native-i18n.js.');
    }
  }
}

// 2f. Patch lib/native-client.js (O(1) cached pageSource & composer-card scoped collectActiveChildren)
let clientChanged = false;
{
  const { text, eol } = readNormalized(clientPath);
  const marker = 'cachedPageSourceEl';
  if (text.includes(marker)) {
    console.log('[pt-patch] lib/native-client.js already patched.');
  } else {
    let out = text;
    out = replaceExact(
      out,
      '  const pageSource = () => document.querySelector(\'[aria-label="Message input"],[data-agy-original-aria-label="Message input"]\') || document.querySelector(\'a[href="/customizations"]\') || document.querySelector(\'#root\')?.firstElementChild || document.body?.firstElementChild;',
      [
        '  let cachedPageSourceEl = null;',
        '  const pageSource = () => {',
        '    if (cachedPageSourceEl?.isConnected) return cachedPageSourceEl;',
        "    const card = typeof document.getElementsByClassName === 'function' ? document.getElementsByClassName('surface-composer-card')[0] : null;",
        '    const msg = card?.querySelector?.(\'[aria-label="Message input"],[data-agy-original-aria-label="Message input"]\')',
        '      || document.querySelector(\'[aria-label="Message input"],[data-agy-original-aria-label="Message input"]\');',
        '    if (msg) { cachedPageSourceEl = msg; return msg; }',
        '    return document.querySelector(\'a[href="/customizations"]\') || document.querySelector(\'#root\')?.firstElementChild || document.body?.firstElementChild;',
        '  };',
      ].join('\n'),
      'native-client O(1) cached pageSource'
    );
    out = replaceExact(
      out,
      [
        "      const inputs = typeof document?.querySelectorAll === 'function'",
        '        ? [...document.querySelectorAll(\'[aria-label="Message input"],[data-agy-original-aria-label="Message input"],[data-testid="agent-input-box"]\')]',
        '        : [];',
      ].join('\n'),
      [
        "      const cards = typeof document?.getElementsByClassName === 'function' ? [...document.getElementsByClassName('surface-composer-card')] : [];",
        '      const inputs = [];',
        '      for (const card of cards) {',
        '        const box = card.closest?.(\'[data-testid="agent-input-box"]\');',
        '        if (box) inputs.push(box);',
        '        const msg = card.querySelector?.(\'[aria-label="Message input"],[data-agy-original-aria-label="Message input"]\');',
        '        if (msg) inputs.push(msg);',
        '      }',
        "      if (!inputs.length && typeof document?.querySelectorAll === 'function') {",
        '        inputs.push(...document.querySelectorAll(\'[aria-label="Message input"],[data-agy-original-aria-label="Message input"],[data-testid="agent-input-box"]\'));',
        '      }',
      ].join('\n'),
      'native-client composer-scoped collectActiveChildren'
    );
    if (dryRun) {
      console.log('[dry-run] Would patch lib/native-client.js');
    } else {
      writeWithEol(clientPath, out, eol);
      clientChanged = true;
      console.log('[pt-patch] Patched lib/native-client.js.');
    }
  }
}

if (dryRun) process.exit(0);

// 3. Syntax check
for (const f of [parserPath, uiPath, sidebarMonitorPath, i18nPath, clientPath]) {
  execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
}
console.log('[pt-patch] Syntax check passed for all agy-powertools files.');

// 4. Recycle ONLY the agy-powertools sidecar via its runtime control API (never Antigravity.exe)
if (!noRestart && (parserChanged || uiChanged || sidebarChanged || i18nChanged || clientChanged) && existsSync(runtimeDir)) {
  const readRecords = () => readdirSync(runtimeDir)
    .filter(f => /^\d+-[\da-f-]+\.json$/.test(f))
    .map(f => {
      try {
        const j = JSON.parse(readFileSync(join(runtimeDir, f), 'utf8'));
        return { ...j, pid: Number(f.split('-')[0]) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  const before = readRecords();
  if (before.length) {
    for (const rec of before) {
      try {
        await fetch(`http://127.0.0.1:${rec.port}/stop`, {
          method: 'POST',
          headers: { authorization: `Bearer ${rec.token}`, 'x-agy-purge': 'false' },
          signal: AbortSignal.timeout(5000),
        });
      } catch {}
    }
    const oldPids = new Set(before.map(r => r.pid));
    let respawned = null;
    for (let i = 0; i < 24; i++) {
      await delay(500);
      const cur = readRecords().filter(r => !oldPids.has(r.pid));
      if (cur.length) {
        respawned = cur[0];
        break;
      }
    }
    if (respawned) {
      console.log(`[pt-patch] Recycled agy-powertools sidecar cleanly (new PID ${respawned.pid}).`);
    } else {
      console.log('[pt-patch] Requested agy-powertools sidecar recycle; restart Antigravity if it does not auto-respawn.');
    }
  }
}
