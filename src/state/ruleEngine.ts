import type { DesignIndex } from '../ir/types';
import {
  DEFAULT_CUSTOM_BUS_COLOR,
  DEFAULT_VIRTUAL_HIER_COLOR,
  type AbstractionRule,
  type CustomBusDef,
  type ViewState,
  type VirtualHierarchyDef,
} from './viewState';

export interface ParsedRuleInput {
  kind: 'bus' | 'hierarchy';
  targetName: string;
  expression: string;
}

/**
 * Parses a declarative rule string like:
 * - `my_bus = top.u_array.act_r0_*`
 * - `bus:ctrl_bus = /valid|ready/`
 * - `hier:col0_pes = *gen_col[0]*`
 */
export function parseRuleLine(
  line: string,
  fallbackKind: 'bus' | 'hierarchy' = 'bus'
): ParsedRuleInput | null {
  const eqIdx = line.indexOf('=');
  if (eqIdx < 0) return null;
  let lhs = line.slice(0, eqIdx).trim();
  const rhs = line.slice(eqIdx + 1).trim();
  if (!lhs || !rhs) return null;

  let kind: 'bus' | 'hierarchy' = fallbackKind;
  if (lhs.toLowerCase().startsWith('bus:')) {
    kind = 'bus';
    lhs = lhs.slice(4).trim();
  } else if (lhs.toLowerCase().startsWith('hier:')) {
    kind = 'hierarchy';
    lhs = lhs.slice(5).trim();
  } else if (lhs.toLowerCase().startsWith('hierarchy:')) {
    kind = 'hierarchy';
    lhs = lhs.slice(10).trim();
  } else if (/hier|group|stage|cluster|col\d/i.test(lhs)) {
    kind = 'hierarchy';
  } else if (/bus|stream|pkt|axi|axis/i.test(lhs)) {
    kind = 'bus';
  }

  if (!lhs) return null;
  return { kind, targetName: lhs, expression: rhs };
}

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const pattern = escaped.replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${pattern}$`, 'i');
}

function compileMatchers(expression: string): Array<(candidate: string) => boolean> {
  const parts = expression
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  return parts.map((token) => {
    // Regex syntax: /pattern/
    if (token.length >= 2 && token.startsWith('/') && token.endsWith('/')) {
      try {
        const re = new RegExp(token.slice(1, -1), 'i');
        return (s: string) => re.test(s);
      } catch {
        return () => false;
      }
    }
    // Glob syntax if wildcard present, otherwise substring match for convenience
    if (token.includes('*') || token.includes('?')) {
      const re = globToRegExp(token);
      return (s: string) => re.test(s);
    }
    const lower = token.toLowerCase();
    return (s: string) => s.toLowerCase().includes(lower);
  });
}

export interface EvaluatedRulesResult {
  ruleVirtualHierarchies: VirtualHierarchyDef[];
  ruleCustomBuses: CustomBusDef[];
  matchCountByRuleId: Record<string, number>;
}

/**
 * Evaluates all enabled declarative rules against the current DesignIndex.
 */
export function evaluateRules(
  rules: AbstractionRule[],
  index: DesignIndex,
  collapsedByRuleId: Record<string, boolean> = {}
): EvaluatedRulesResult {
  const ruleVirtualHierarchies: VirtualHierarchyDef[] = [];
  const ruleCustomBuses: CustomBusDef[] = [];
  const matchCountByRuleId: Record<string, number> = {};

  const allNetPaths = Array.from(index.allNetByPath.keys());

  for (const rule of rules) {
    const matchers = compileMatchers(rule.expression);
    if (matchers.length === 0) {
      matchCountByRuleId[rule.id] = 0;
      continue;
    }

    if (rule.kind === 'hierarchy') {
      const matched = index.allModulePaths.filter((mp) => {
        const mod = index.moduleByPath.get(mp);
        return matchers.some((m) => m(mp) || (mod ? m(mod.name) || m(mod.moduleName) : false));
      });
      matchCountByRuleId[rule.id] = matched.length;
      if (rule.enabled && matched.length > 0) {
        ruleVirtualHierarchies.push({
          id: `rule_vh_${rule.id}`,
          name: rule.targetName,
          memberPaths: matched,
          color: rule.color ?? DEFAULT_VIRTUAL_HIER_COLOR,
          fromRuleId: rule.id,
        });
      }
    } else {
      const matched = allNetPaths.filter((np) => {
        const net = index.allNetByPath.get(np);
        return matchers.some((m) => m(np) || (net ? m(net.name) : false));
      });
      matchCountByRuleId[rule.id] = matched.length;
      if (rule.enabled && matched.length > 0) {
        const busId = `rule_bus_${rule.id}`;
        ruleCustomBuses.push({
          id: busId,
          name: rule.targetName,
          memberIds: matched,
          color: rule.color ?? DEFAULT_CUSTOM_BUS_COLOR,
          collapsed: collapsedByRuleId[busId] ?? true,
          fromRuleId: rule.id,
        });
      }
    }
  }

  return { ruleVirtualHierarchies, ruleCustomBuses, matchCountByRuleId };
}

export function mergeEffectiveAbstractions(
  viewState: ViewState,
  index: DesignIndex
): {
  virtualHierarchies: VirtualHierarchyDef[];
  customBuses: CustomBusDef[];
  matchCountByRuleId: Record<string, number>;
} {
  const collapsedByRuleId: Record<string, boolean> = {};
  for (const b of viewState.customBuses) {
    if (b.fromRuleId) collapsedByRuleId[b.id] = b.collapsed;
  }
  const { ruleVirtualHierarchies, ruleCustomBuses, matchCountByRuleId } = evaluateRules(
    viewState.rules,
    index,
    collapsedByRuleId
  );

  // Exclude rule-derived entries stored manually if any
  const manualHierarchies = viewState.virtualHierarchies.filter((vh) => !vh.fromRuleId);
  const manualBuses = viewState.customBuses.filter((b) => !b.fromRuleId);

  return {
    virtualHierarchies: [...manualHierarchies, ...ruleVirtualHierarchies],
    customBuses: [...manualBuses, ...ruleCustomBuses],
    matchCountByRuleId,
  };
}
