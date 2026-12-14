import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Wrench,
  XCircle
} from 'lucide-react';
import {
  syncActEvidenceLists,
  syncConfrontationsFromEvidence,
  syncCulpritFlags
} from '../../engine/autofix';
import type { AutoFixKind, ValidationResult, ValidationTarget } from '../../engine/validator';
import type { CaseScenario } from '../../types/case';

export interface GraphValidatorTabProps {
  scenario: CaseScenario;
  validation: ValidationResult;
  onChange: (next: CaseScenario) => void;
  onNavigateTarget: (target: ValidationTarget) => void;
}

interface PositionedNode {
  id: string;
  label: string;
  subLabel: string;
  x: number;
  y: number;
  kind: 'open' | 'code' | 'confrontation' | 'chain';
  unreachable: boolean;
  cyclic: boolean;
  target: ValidationTarget;
}

interface GraphEdge {
  fromId: string;
  toId: string;
  label: string;
  kind: 'confrontation' | 'chain';
}

const COL_W = 240;
const NODE_W = 190;
const NODE_H = 66;
const ROW_GAP = 22;

export const GraphValidatorTab: React.FC<GraphValidatorTabProps> = ({
  scenario,
  validation,
  onChange,
  onNavigateTarget
}) => {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'ERROR' | 'WARNING'>('ALL');
  const [graphScale, setGraphScale] = useState<number>(1);

  const reachableSet = useMemo(
    () => new Set(validation.reachableEvidenceIds),
    [validation.reachableEvidenceIds]
  );
  const cyclicSet = useMemo(
    () => new Set(validation.cyclicEvidenceIds),
    [validation.cyclicEvidenceIds]
  );

  const { nodes, edges, svgWidth, svgHeight, columns } = useMemo(() => {
    const sortedActs = [...scenario.acts].sort((a, b) => a.order - b.order);
    const positionedNodes: PositionedNode[] = [];
    const colHeaders: Array<{ x: number; title: string }> = [];

    sortedActs.forEach((act, colIdx) => {
      const colX = 24 + colIdx * COL_W;
      colHeaders.push({ x: colX, title: `Акт ${act.order}: ${act.id}` });
      const items = scenario.evidence.filter((ev) => ev.act_id === act.id);
      items.forEach((ev, rowIdx) => {
        const y = 56 + rowIdx * (NODE_H + ROW_GAP);
        const kind =
          ev.initial_status === 'open'
            ? 'open'
            : ev.unlock_condition?.type === 'code'
              ? 'code'
              : 'confrontation';
        positionedNodes.push({
          id: ev.id,
          label: `${ev.id} · ${ev.media_type}`,
          subLabel: ev.title,
          x: colX,
          y,
          kind,
          unreachable: ev.initial_status === 'locked' && !reachableSet.has(ev.id),
          cyclic: cyclicSet.has(ev.id),
          target: { tab: 'evidence', entityId: ev.id }
        });
      });
    });

    const chainColX = 24 + sortedActs.length * COL_W;
    colHeaders.push({ x: chainColX, title: 'Цепочки финала' });
    scenario.finale.proof_chains.forEach((chain, rowIdx) => {
      const y = 56 + rowIdx * (NODE_H + ROW_GAP);
      positionedNodes.push({
        id: `chain::${chain.id}`,
        label: chain.id,
        subLabel: chain.name,
        x: chainColX,
        y,
        kind: 'chain',
        unreachable: false,
        cyclic: false,
        target: { tab: 'finale' }
      });
    });

    const graphEdges: GraphEdge[] = [];
    const seenEdges = new Set<string>();
    for (const suspect of scenario.suspects) {
      for (const rule of suspect.confrontations) {
        if (!rule.unlocks_evidence_id) continue;
        const key = `${rule.evidence_id}->${rule.unlocks_evidence_id}:${suspect.id}`;
        if (seenEdges.has(key)) continue;
        seenEdges.add(key);
        graphEdges.push({
          fromId: rule.evidence_id,
          toId: rule.unlocks_evidence_id,
          label: suspect.id,
          kind: 'confrontation'
        });
      }
    }

    for (const chain of scenario.finale.proof_chains) {
      for (const evId of chain.evidence_ids) {
        graphEdges.push({
          fromId: evId,
          toId: `chain::${chain.id}`,
          label: 'доказ.',
          kind: 'chain'
        });
      }
    }

    const maxRows = Math.max(
      1,
      ...sortedActs.map(
        (a) => scenario.evidence.filter((ev) => ev.act_id === a.id).length
      ),
      scenario.finale.proof_chains.length
    );

    const width = Math.max(760, 48 + (sortedActs.length + 1) * COL_W);
    const height = Math.max(260, 76 + maxRows * (NODE_H + ROW_GAP));

    return {
      nodes: positionedNodes,
      edges: graphEdges,
      svgWidth: width,
      svgHeight: height,
      columns: colHeaders
    };
  }, [scenario, reachableSet, cyclicSet]);

  const nodeById = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes]
  );

  const visibleIssues = validation.issues.filter(
    (issue) => severityFilter === 'ALL' || issue.severity === severityFilter
  );

  const availableAutoFixes = useMemo(() => {
    const set = new Set<AutoFixKind>();
    for (const issue of validation.issues) {
      if (issue.autoFixable) set.add(issue.autoFixable);
    }
    return Array.from(set);
  }, [validation.issues]);

  const applyAutoFix = (kind: AutoFixKind) => {
    if (kind === 'sync_act_lists') {
      onChange(syncActEvidenceLists(scenario));
    } else if (kind === 'sync_confrontations') {
      onChange(syncConfrontationsFromEvidence(scenario));
    } else if (kind === 'sync_culprit_flag') {
      onChange(syncCulpritFlags(scenario));
    }
  };

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="card stack">
        <div className="row-between">
          <div className="row">
            <GitBranch size={18} />
            <h3>Граф зависимостей и разблокировок</h3>
          </div>
          <div className="row">
            {[0.85, 1, 1.2].map((scale) => (
              <button
                key={scale}
                type="button"
                className={`btn btn-sm ${graphScale === scale ? 'btn-primary' : ''}`}
                onClick={() => setGraphScale(scale)}
              >
                {Math.round(scale * 100)}%
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          <span className="badge badge-success">Открытая сразу</span>
          <span className="badge">
            <KeyRound size={12} /> Код доступа
          </span>
          <span className="badge badge-accent">Конфронтация (пунктир)</span>
          <span className="badge badge-danger">Недостижимая / Цикл</span>
        </div>

        <div
          style={{
            overflow: 'auto',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-elevated)',
            maxHeight: '520px'
          }}
        >
          <svg
            width={svgWidth * graphScale}
            height={svgHeight * graphScale}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          >
            <defs>
              <marker
                id="cf-arrow-conf"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
              </marker>
              <marker
                id="cf-arrow-chain"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--success)" />
              </marker>
            </defs>

            {columns.map((col, idx) => (
              <text
                key={idx}
                x={col.x}
                y={30}
                fill="var(--text-secondary)"
                fontSize="12"
                fontWeight="700"
                fontFamily="var(--font-mono)"
              >
                {col.title}
              </text>
            ))}

            {edges.map((edge, idx) => {
              const from = nodeById.get(edge.fromId);
              const to = nodeById.get(edge.toId);
              if (!from || !to) return null;

              const x1 = from.x + NODE_W;
              const y1 = from.y + NODE_H / 2;
              const x2 = to.x;
              const y2 = to.y + NODE_H / 2;
              const midX = (x1 + x2) / 2;
              const pathD = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
              const color = edge.kind === 'chain' ? 'var(--success)' : 'var(--accent)';
              const marker =
                edge.kind === 'chain' ? 'url(#cf-arrow-chain)' : 'url(#cf-arrow-conf)';

              return (
                <g key={idx}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={color}
                    strokeWidth="2"
                    strokeDasharray={edge.kind === 'chain' ? '4 3' : undefined}
                    markerEnd={marker}
                    opacity="0.82"
                  />
                  {edge.kind === 'confrontation' && (
                    <text
                      x={midX}
                      y={(y1 + y2) / 2 - 5}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                      fill="var(--text-primary)"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {nodes.map((node) => {
              const stroke = node.unreachable || node.cyclic
                ? 'var(--danger)'
                : node.kind === 'chain'
                  ? 'var(--success)'
                  : node.kind === 'open'
                    ? 'var(--border-strong)'
                    : 'var(--accent)';
              const fill = node.unreachable || node.cyclic
                ? 'var(--danger-soft)'
                : node.kind === 'chain'
                  ? 'var(--success-soft)'
                  : 'var(--bg-surface)';
              const dash =
                node.cyclic || node.kind === 'confrontation' ? '5 3' : undefined;

              const truncatedTitle =
                node.subLabel.length > 26
                  ? `${node.subLabel.slice(0, 25)}…`
                  : node.subLabel;

              return (
                <g
                  key={node.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onNavigateTarget(node.target)}
                >
                  <rect
                    x={node.x}
                    y={node.y}
                    width={NODE_W}
                    height={NODE_H}
                    rx="6"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="2"
                    strokeDasharray={dash}
                  />
                  <text
                    x={node.x + 10}
                    y={node.y + 22}
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                    fill="var(--text-primary)"
                  >
                    {node.kind === 'code' ? `🔑 ${node.label}` : node.label}
                  </text>
                  <text
                    x={node.x + 10}
                    y={node.y + 44}
                    fontSize="11"
                    fill="var(--text-secondary)"
                  >
                    {truncatedTitle}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="card stack">
        <div className="row-between">
          <div className="row">
            {validation.valid ? (
              <CheckCircle2 size={20} color="var(--success)" />
            ) : (
              <XCircle size={20} color="var(--danger)" />
            )}
            <h3>
              Отчет валидатора: ошибок {validation.errors.length}, предупреждений{' '}
              {validation.warnings.length}
            </h3>
          </div>

          <div className="row">
            <button
              type="button"
              className={`btn btn-sm ${severityFilter === 'ALL' ? 'btn-primary' : ''}`}
              onClick={() => setSeverityFilter('ALL')}
            >
              Все ({validation.issues.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${severityFilter === 'ERROR' ? 'btn-primary' : ''}`}
              onClick={() => setSeverityFilter('ERROR')}
            >
              Ошибки ({validation.errors.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${severityFilter === 'WARNING' ? 'btn-primary' : ''}`}
              onClick={() => setSeverityFilter('WARNING')}
            >
              Предупреждения ({validation.warnings.length})
            </button>
          </div>
        </div>

        {availableAutoFixes.length > 0 && (
          <div className="row" style={{ padding: '0.5rem', background: 'var(--bg-elevated)', borderRadius: 'var(--radius-sm)' }}>
            <Wrench size={16} />
            <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Автоисправления:</span>
            {availableAutoFixes.includes('sync_act_lists') && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyAutoFix('sync_act_lists')}
              >
                Синхронизировать списки актов (VAL-06)
              </button>
            )}
            {availableAutoFixes.includes('sync_confrontations') && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyAutoFix('sync_confrontations')}
              >
                Синхронизировать конфронтации и min_act (VAL-06/07)
              </button>
            )}
            {availableAutoFixes.includes('sync_culprit_flag') && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyAutoFix('sync_culprit_flag')}
              >
                Синхронизировать флаг виновного (VAL-08)
              </button>
            )}
          </div>
        )}

        {visibleIssues.length === 0 ? (
          <div
            className="card"
            style={{ background: 'var(--success-soft)', borderColor: 'var(--success)' }}
          >
            Замечания выбранного уровня отсутствуют. Логика графа непротиворечива.
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Код / Уровень</th>
                  <th>Класс</th>
                  <th>Путь</th>
                  <th>Описание</th>
                  <th>Переход</th>
                </tr>
              </thead>
              <tbody>
                {visibleIssues.map((issue) => (
                  <tr key={issue.id}>
                    <td>
                      <span
                        className={`badge ${
                          issue.severity === 'ERROR' ? 'badge-danger' : 'badge-warning'
                        }`}
                      >
                        {issue.severity === 'ERROR' ? (
                          <XCircle size={12} />
                        ) : (
                          <AlertTriangle size={12} />
                        )}
                        {issue.caseId} ({issue.severity})
                      </span>
                    </td>
                    <td className="mono">{issue.errorClass}</td>
                    <td className="mono" style={{ fontSize: '0.8rem' }}>
                      {issue.path}
                    </td>
                    <td>{issue.message}</td>
                    <td>
                      {issue.target && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onNavigateTarget(issue.target!)}
                        >
                          Перейти
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
