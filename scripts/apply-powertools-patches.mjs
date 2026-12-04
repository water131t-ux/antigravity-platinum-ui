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

if (!existsSync(parserPath) || !existsSync(uiPath)) {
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
      '            const parentCs = typeof getComputedStyle === \'function\' && actionRow.parentElement ? getComputedStyle(actionRow.parentElement) : null;',
      '            const parentFlex = Boolean(parentCs && String(parentCs.display || \'\').includes(\'flex\') && (parentCs.flexWrap === \'wrap\' || parentCs.flexDirection === \'column\' || actionRow.nextElementSibling));',
      '            const metaParent = parentFlex ? actionRow.parentElement : actionRow;',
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

if (dryRun) process.exit(0);

// 3. Syntax check
for (const f of [parserPath, uiPath]) {
  execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
}
console.log('[pt-patch] Syntax check passed for both agy-powertools files.');

// 4. Recycle ONLY the agy-powertools sidecar via its runtime control API (never Antigravity.exe)
if (!noRestart && (parserChanged || uiChanged) && existsSync(runtimeDir)) {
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
