import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileCheck2, FolderSearch, Users } from 'lucide-react';
import type {
  EngineAction,
  PlayerTag,
  PlayerViewState,
  SchemaAnnotation,
  SpotlightItem,
  TextHighlight
} from '../../types/session';
import { EvidenceModal } from '../viewers/EvidenceModal';
import { BriefingScreen } from './BriefingScreen';
import { BulletinsModal } from './BulletinsModal';
import { EvidenceBoard } from './EvidenceBoard';
import { FinalePanel } from './FinalePanel';
import { NotesDrawer } from './NotesDrawer';
import { SuspectPortraitModal } from './SuspectPortraitModal';
import { SuspectsPanel } from './SuspectsPanel';
import { ToastBanner } from './ToastBanner';
import { TopStatusBar } from './TopStatusBar';
import { TutorialModal } from './TutorialModal';

const TUTORIAL_STORAGE_KEY = 'caseflow:tutorial-completed:v1';

export interface PlayerViewProps {
  playerView: PlayerViewState;
  textScale: number;
  onChangeTextScale: (scale: number) => void;
  onDispatch: (action: EngineAction) => boolean;
  onExportSave: () => void;
  onOpenGmTab: () => void;
  onOpenGmOverlay: () => void;
  onBackHome: () => void;
  readOnly?: boolean;
  canToggleTags?: boolean;
  canEditBoard?: boolean;
  lanLabel?: string | null;
  lanOnline?: boolean;
  onOpenLanModal?: () => void;
  onSpotlight?: (item: SpotlightItem | null) => void;
  activeSpotlight?: SpotlightItem | null;
  onDismissSpotlight?: () => void;
  boardViewMode?: 'archive' | 'board';
  onBoardViewModeChange?: (mode: 'archive' | 'board') => void;
}

const EMPTY_ANNOTATION: SchemaAnnotation = { pins: [], strokes: [] };

export const PlayerView: React.FC<PlayerViewProps> = ({
  playerView,
  textScale,
  onChangeTextScale,
  onDispatch,
  onExportSave,
  onOpenGmTab,
  onOpenGmOverlay,
  onBackHome,
  readOnly = false,
  canToggleTags,
  canEditBoard,
  lanLabel = null,
  lanOnline = true,
  onOpenLanModal,
  onSpotlight,
  activeSpotlight = null,
  onDismissSpotlight,
  boardViewMode,
  onBoardViewModeChange
}) => {
  const [activeTab, setActiveTab] = useState<'evidence' | 'suspects' | 'finale'>('evidence');
  const [openEvidenceId, setOpenEvidenceId] = useState<string | null>(null);
  const [openSuspectId, setOpenSuspectId] = useState<string | null>(null);
  const [briefingModalOpen, setBriefingModalOpen] = useState(false);
  const [bulletinsOpen, setBulletinsOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [boardFullscreenHost, setBoardFullscreenHost] = useState<HTMLElement | null>(null);
  const handledSpotlightRef = useRef<number>(0);

  useEffect(() => {
    if (playerView.status === 'submitted' || playerView.status === 'revealed') {
      setActiveTab('finale');
    }
  }, [playerView.status]);

  useEffect(() => {
    if (readOnly || playerView.status !== 'active') return;
    try {
      if (window.localStorage.getItem(TUTORIAL_STORAGE_KEY) !== '1') {
        setTutorialOpen(true);
      }
    } catch {
      // Ignore storage access errors in private contexts
    }
  }, [playerView.status, readOnly]);

  useEffect(() => {
    if (!activeSpotlight || activeSpotlight.setAt <= handledSpotlightRef.current) return;
    handledSpotlightRef.current = activeSpotlight.setAt;
    if (activeSpotlight.kind === 'board') {
      setOpenEvidenceId(null);
      setOpenSuspectId(null);
      setActiveTab('evidence');
      onBoardViewModeChange?.('board');
    } else if (activeSpotlight.kind === 'evidence') {
      if (playerView.openEvidence.some((e) => e.id === activeSpotlight.id)) {
        setOpenSuspectId(null);
        setOpenEvidenceId(activeSpotlight.id);
      }
    } else if (activeSpotlight.kind === 'suspect') {
      if (playerView.suspects.some((s) => s.id === activeSpotlight.id)) {
        setOpenEvidenceId(null);
        setOpenSuspectId(activeSpotlight.id);
      }
    }
  }, [activeSpotlight, playerView.openEvidence, playerView.suspects, onBoardViewModeChange]);

  const handleCloseTutorial = () => {
    setTutorialOpen(false);
    try {
      window.localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors in private contexts
    }
  };

  const activeModalEvidence = openEvidenceId
    ? playerView.openEvidence.find((e) => e.id === openEvidenceId) ?? null
    : null;

  const activeModalSuspect = openSuspectId
    ? playerView.suspects.find((s) => s.id === openSuspectId) ?? null
    : null;

  const handleOpenEvidence = (evidenceId: string) => {
    if (!readOnly) {
      onDispatch({ type: 'MARK_EVIDENCE_SEEN', evidenceId });
    }
    setOpenEvidenceId(evidenceId);
  };

  if (playerView.status === 'briefing') {
    return (
      <>
        <TopStatusBar
          playerView={playerView}
          textScale={textScale}
          onChangeTextScale={onChangeTextScale}
          onAdvanceAct={() => onDispatch({ type: 'PLAYER_ADVANCE_ACT' })}
          onOpenBriefing={() => setBriefingModalOpen(true)}
          onOpenBulletins={() => setBulletinsOpen(true)}
          onOpenTutorial={() => setTutorialOpen(true)}
          onToggleNotes={() => setNotesOpen(true)}
          onExportSave={onExportSave}
          onOpenGmTab={onOpenGmTab}
          onOpenGmOverlay={onOpenGmOverlay}
          onBackHome={onBackHome}
          readOnly={readOnly}
          lanLabel={lanLabel}
          lanOnline={lanOnline}
          onOpenLanModal={onOpenLanModal}
        />
        <BriefingScreen
          playerView={playerView}
          readOnly={readOnly}
          onStartGame={() => onDispatch({ type: 'START_GAME' })}
        />
        {!readOnly && (
          <NotesDrawer
            open={notesOpen}
            notes={playerView.teamNotes}
            onChange={(notes) => onDispatch({ type: 'SET_TEAM_NOTES', notes })}
            onClose={() => setNotesOpen(false)}
          />
        )}
        {tutorialOpen && <TutorialModal onClose={handleCloseTutorial} />}
      </>
    );
  }

  return (
    <>
      <TopStatusBar
        playerView={playerView}
        textScale={textScale}
        onChangeTextScale={onChangeTextScale}
        onAdvanceAct={() => onDispatch({ type: 'PLAYER_ADVANCE_ACT' })}
        onOpenBriefing={() => setBriefingModalOpen(true)}
        onOpenBulletins={() => setBulletinsOpen(true)}
        onOpenTutorial={() => setTutorialOpen(true)}
        onToggleNotes={() => setNotesOpen(true)}
        onExportSave={onExportSave}
        onOpenGmTab={onOpenGmTab}
        onOpenGmOverlay={onOpenGmOverlay}
        onBackHome={onBackHome}
        readOnly={readOnly}
        lanLabel={lanLabel}
        lanOnline={lanOnline}
        onOpenLanModal={onOpenLanModal}
      />

      <main className="container" style={{ flex: 1 }}>
        {activeSpotlight && onDismissSpotlight && (
          <div className="spotlight-banner" style={{ marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
              Выведено на общий экран (
              {activeSpotlight.by === 'gm'
                ? 'ведущим'
                : activeSpotlight.by === 'player'
                  ? activeSpotlight.byLabel
                    ? `игроком ${activeSpotlight.byLabel}`
                    : 'игроком'
                  : 'штабом'}
              )
            </span>
            <button type="button" className="btn btn-sm" onClick={onDismissSpotlight}>
              Скрыть
            </button>
          </div>
        )}

        <ToastBanner
          notifications={playerView.notifications}
          onDismiss={
            readOnly
              ? () => {}
              : (notificationId) =>
                  onDispatch({ type: 'DISMISS_NOTIFICATION', notificationId })
          }
        />

        <nav className="tabs-bar" aria-label="Разделы штаба расследования" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'evidence' ? 'active' : ''}`}
            onClick={() => setActiveTab('evidence')}
          >
            <FolderSearch size={17} />
            Доска улик ({playerView.openEvidence.length})
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'suspects' ? 'active' : ''}`}
            onClick={() => setActiveTab('suspects')}
          >
            <Users size={17} />
            Досье и допросы ({playerView.suspects.length})
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'finale' ? 'active' : ''}`}
            onClick={() => setActiveTab('finale')}
          >
            <FileCheck2 size={17} />
            Финальный рапорт
          </button>
        </nav>

        {activeTab === 'evidence' && (
          <EvidenceBoard
            playerView={playerView}
            readOnly={readOnly}
            canToggleTags={canToggleTags}
            canEditBoard={canEditBoard}
            viewMode={boardViewMode}
            onViewModeChange={onBoardViewModeChange}
            onOpenEvidence={handleOpenEvidence}
            onSubmitCode={(evidenceId, code) =>
              onDispatch({ type: 'SUBMIT_ACCESS_CODE', evidenceId, code })
            }
            onUpdateBoard={(board) =>
              onDispatch({ type: 'UPDATE_INVESTIGATION_BOARD', board })
            }
            onAddStickyNote={(payload) =>
              onDispatch({ type: 'ADD_BOARD_STICKY_NOTE', ...payload })
            }
            onClearBoard={() => onDispatch({ type: 'CLEAR_INVESTIGATION_BOARD' })}
            onToggleTag={(evidenceId, tag) =>
              onDispatch({ type: 'TOGGLE_EVIDENCE_TAG', evidenceId, tag })
            }
            onOpenSuspectPortrait={(suspectId) => setOpenSuspectId(suspectId)}
            onSpotlightBoard={
              onSpotlight
                ? () => onSpotlight({ kind: 'board', setAt: Date.now(), by: 'host' })
                : undefined
            }
            onFullscreenHostChange={setBoardFullscreenHost}
          />
        )}

        {activeTab === 'suspects' && (
          <SuspectsPanel
            playerView={playerView}
            readOnly={readOnly}
            onAskBasicQa={(suspectId, qaIndex) =>
              onDispatch({ type: 'ASK_BASIC_QA', suspectId, qaIndex })
            }
            onPresentEvidence={(suspectId, evidenceId) =>
              onDispatch({ type: 'PRESENT_EVIDENCE', suspectId, evidenceId })
            }
            onOpenEvidence={handleOpenEvidence}
            onSpotlightSuspect={
              onSpotlight
                ? (suspectId) =>
                    onSpotlight({ kind: 'suspect', id: suspectId, setAt: Date.now(), by: 'host' })
                : undefined
            }
          />
        )}

        {activeTab === 'finale' && (
          <FinalePanel
            playerView={playerView}
            readOnly={readOnly}
            onSubmitFinale={(payload) =>
              onDispatch({ type: 'SUBMIT_FINALE', ...payload })
            }
            onToggleDebriefAllEvidence={(show) =>
              onDispatch({ type: 'TOGGLE_DEBRIEF_ALL_EVIDENCE', show })
            }
            onOpenEvidence={handleOpenEvidence}
          />
        )}
      </main>

      {activeModalEvidence &&
        (() => {
          const modal = (
            <EvidenceModal
              storageKey={playerView.storageKey}
              evidence={activeModalEvidence}
              highlights={playerView.documentHighlights[activeModalEvidence.id] ?? []}
              schemaAnnotation={
                playerView.schemaAnnotations[activeModalEvidence.id] ?? EMPTY_ANNOTATION
              }
              readOnly={readOnly}
              canToggleTags={canToggleTags}
              onSpotlight={
                onSpotlight
                  ? () =>
                      onSpotlight({
                        kind: 'evidence',
                        id: activeModalEvidence.id,
                        setAt: Date.now(),
                        by: 'host'
                      })
                  : undefined
              }
              onClose={() => setOpenEvidenceId(null)}
              onToggleTag={(tag: PlayerTag) =>
                onDispatch({
                  type: 'TOGGLE_EVIDENCE_TAG',
                  evidenceId: activeModalEvidence.id,
                  tag
                })
              }
              onRevealHint={() =>
                onDispatch({
                  type: 'REVEAL_EVIDENCE_HINT',
                  evidenceId: activeModalEvidence.id
                })
              }
              onAddHighlight={(highlight: TextHighlight) =>
                onDispatch({
                  type: 'ADD_DOC_HIGHLIGHT',
                  evidenceId: activeModalEvidence.id,
                  highlight
                })
              }
              onRemoveHighlight={(highlightId: string) =>
                onDispatch({
                  type: 'REMOVE_DOC_HIGHLIGHT',
                  evidenceId: activeModalEvidence.id,
                  highlightId
                })
              }
              onUpdateSchema={(annotation: SchemaAnnotation) =>
                onDispatch({
                  type: 'UPDATE_SCHEMA_ANNOTATION',
                  evidenceId: activeModalEvidence.id,
                  annotation
                })
              }
              onClearSchema={() =>
                onDispatch({
                  type: 'CLEAR_SCHEMA_ANNOTATION',
                  evidenceId: activeModalEvidence.id
                })
              }
              onAppendNote={(text: string) => {
                const sep = playerView.teamNotes.trim() ? '\n' : '';
                onDispatch({
                  type: 'SET_TEAM_NOTES',
                  notes: `${playerView.teamNotes}${sep}${text}`
                });
              }}
            />
          );
          return boardFullscreenHost && boardFullscreenHost.isConnected
            ? createPortal(modal, boardFullscreenHost)
            : modal;
        })()}

      {activeModalSuspect &&
        (() => {
          const modal = (
            <SuspectPortraitModal
              storageKey={playerView.storageKey}
              suspect={activeModalSuspect}
              onSpotlight={
                onSpotlight
                  ? () =>
                      onSpotlight({
                        kind: 'suspect',
                        id: activeModalSuspect.id,
                        setAt: Date.now(),
                        by: 'host'
                      })
                  : undefined
              }
              onClose={() => setOpenSuspectId(null)}
            />
          );
          return boardFullscreenHost && boardFullscreenHost.isConnected
            ? createPortal(modal, boardFullscreenHost)
            : modal;
        })()}

      {briefingModalOpen && (
        <BriefingScreen
          playerView={playerView}
          isModal
          onClose={() => setBriefingModalOpen(false)}
        />
      )}

      {bulletinsOpen && (
        <BulletinsModal
          storageKey={playerView.storageKey}
          bulletins={playerView.publishedBulletins}
          onClose={() => setBulletinsOpen(false)}
        />
      )}

      {!readOnly && (
        <NotesDrawer
          open={notesOpen}
          notes={playerView.teamNotes}
          onChange={(notes) => onDispatch({ type: 'SET_TEAM_NOTES', notes })}
          onClose={() => setNotesOpen(false)}
        />
      )}

      {tutorialOpen && <TutorialModal onClose={handleCloseTutorial} />}
    </>
  );
};
