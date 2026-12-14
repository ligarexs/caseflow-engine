import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPin } from '../../src/engine/crypto';
import { applyEngineAction, createInitialSession } from '../../src/engine/stateMachine';
import type { CaseScenario } from '../../src/types/case';
import { createLanServer, type LanServerHandle } from '../lanServer';

function createLanFixtureScenario(): CaseScenario {
  return {
    schema_version: '1.0',
    passport: {
      case_id: 'CASE-LAN-SPEC',
      title: 'Тестовое дело для LAN-режима',
      archive_number: 'LAN-001',
      visual_theme: 'archive_classic',
      setting: 'Изолированный тестовый стенд',
      timer_minutes: 30,
      difficulty: 'medium',
      mode: {
        act_switching: 'manual_gm',
        hints_enabled: true,
        live_validation_enabled: false,
        reveal_solution_at_end: false,
        max_basic_questions_per_suspect: 2,
        max_confrontations_per_suspect: 3
      },
      briefing: 'Вводный текст для команды.'
    },
    acts: [
      {
        id: 'ACT-1',
        order: 1,
        title: 'Акт первый',
        recommended_duration_minutes: 15,
        trigger: 'manual_gm',
        goal: 'Изучить открытые материалы',
        open_evidence: ['EV-OPEN'],
        locked_evidence: ['EV-LOCKED']
      },
      {
        id: 'ACT-2',
        order: 2,
        title: 'Акт второй',
        recommended_duration_minutes: 15,
        trigger: 'manual_gm',
        goal: 'Завершить проверку',
        open_evidence: ['EV-ACT2'],
        locked_evidence: []
      }
    ],
    evidence: [
      {
        id: 'EV-OPEN',
        title: 'Открытая аудиозапись',
        media_type: 'audio',
        media_src: 'assets/audio/open.mp3',
        act_id: 'ACT-1',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: true,
        content: 'Публичное содержание открытого материала.',
        gm_note: 'SECRET_GM_NOTE_OPEN'
      },
      {
        id: 'EV-LOCKED',
        title: 'Закрытое фото по коду',
        media_type: 'photo',
        media_src: 'assets/evidence/locked.png',
        act_id: 'ACT-1',
        initial_status: 'locked',
        unlock_condition: {
          type: 'code',
          access_code: 'KEY-77',
          code_prompt: 'Введите код',
          min_act: 'ACT-1'
        },
        is_true_clue: true,
        content: 'SECRET_LOCKED_EVIDENCE_TEXT',
        gm_note: 'SECRET_GM_NOTE_LOCKED'
      },
      {
        id: 'EV-ACT2',
        title: 'Материал второго акта',
        media_type: 'document',
        media_src: 'assets/evidence/act2.png',
        act_id: 'ACT-2',
        initial_status: 'open',
        unlock_condition: null,
        is_true_clue: false,
        content: 'SECRET_FUTURE_ACT2_TEXT'
      }
    ],
    suspects: [
      {
        id: 'S-01',
        name: 'Тестовый Фигурант',
        age: 35,
        role: 'Свидетель',
        portrait_src: 'assets/portraits/s01.png',
        is_culprit: true,
        bio: 'Краткая биография.',
        motive: 'Краткий мотив.',
        alibi: 'Краткое алиби.',
        basic_qa: [{ question: 'Первый вопрос', answer: 'SECRET_UNASKED_QA_ANSWER' }],
        confrontations: [
          {
            evidence_id: 'EV-OPEN',
            min_act: 'ACT-2',
            response: 'SECRET_FUTURE_CONFRONTATION_RESPONSE',
            unlocks_evidence_id: null
          }
        ]
      }
    ],
    finale: {
      culprit_id: 'S-01',
      questions: [
        {
          id: 'Q-1',
          question: 'Кто виновен?',
          expected_answer: 'SECRET_EXPECTED_ANSWER'
        }
      ],
      proof_chains: [
        {
          id: 'PROOF-1',
          name: 'Основная цепочка',
          evidence_ids: ['EV-OPEN']
        }
      ],
      solution_key: 'SECRET_SOLUTION_KEY'
    }
  };
}

async function buildArchiveBytes(scenario: CaseScenario): Promise<Blob> {
  const zip = new JSZip();
  zip.file('case.json', JSON.stringify(scenario));
  zip.file('assets/audio/open.mp3', Buffer.from('0123456789abcdef', 'utf-8'));
  zip.file('assets/evidence/locked.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  zip.file('assets/evidence/act2.png', Buffer.from([137, 80, 78, 71, 1, 2, 3, 4]));
  zip.file('assets/portraits/s01.png', Buffer.from([137, 80, 78, 71, 9, 8, 7, 6]));
  return zip.generateAsync({ type: 'blob' });
}

describe('LAN server endpoints, SSE, spoiler isolation & auth boundaries', () => {
  const handles: LanServerHandle[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function startTestServer() {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'caseflow-lan-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'index.html'), '<html><body>Test</body></html>', 'utf-8');
    const handle = await createLanServer({
      distDir: tmpDir,
      host: '127.0.0.1',
      port: 0,
      tickIntervalMs: 5000
    });
    handles.push(handle);
    return handle;
  }

  it('enforces asset spoiler guards, GM PIN auth, role separation, sticky notes, spotlight, and SSE sync', async () => {
    const srv = await startTestServer();
    const base = `http://127.0.0.1:${srv.port}`;

    // Health check
    const healthRes = await fetch(`${base}/api/lan/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { ok: boolean; port: number };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.port).toBe(srv.port);

    // Create room with ZIP archive
    const scenario = createLanFixtureScenario();
    const pinHash = await hashPin('1234', 'ses-lan-test');
    let session = createInitialSession({
      sessionId: 'ses-lan-test',
      storageKey: 'pkg::ses-lan-test',
      scenario,
      soloMode: false,
      gmPinHash: pinHash,
      now: 1000
    });
    session = applyEngineAction(scenario, session, { type: 'START_GAME' }, 1010);

    const createRes = await fetch(`${base}/api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario, session })
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { roomId: string; hostToken: string };
    const { roomId, hostToken } = created;

    const archiveBytes = await buildArchiveBytes(scenario);
    const uploadRes = await fetch(`${base}/api/lan/rooms/${roomId}/archive`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${hostToken}`,
        'Content-Type': 'application/zip'
      },
      body: archiveBytes
    });
    expect(uploadRes.status).toBe(200);
    const uploadJson = (await uploadRes.json()) as { assetCount: number };
    expect(uploadJson.assetCount).toBe(4);

    // Player endpoint must never expose secrets
    const playerRes = await fetch(`${base}/api/lan/rooms/${roomId}/player`);
    expect(playerRes.status).toBe(200);
    const playerText = await playerRes.text();
    expect(playerText).not.toContain('SECRET_');

    // Asset spoiler guards: portrait (200), open MP3 + Range 206, locked evidence (403), act2 evidence (403)
    const portraitRes = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/portraits/s01.png`);
    expect(portraitRes.status).toBe(200);

    const rangeRes = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/audio/open.mp3`, {
      headers: { Range: 'bytes=0-3' }
    });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe('bytes 0-3/16');
    expect(await rangeRes.text()).toBe('0123');

    const lockedAssetRes = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/evidence/locked.png`);
    expect(lockedAssetRes.status).toBe(403);

    const futureAssetRes = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/evidence/act2.png`);
    expect(futureAssetRes.status).toBe(403);

    // Auth boundaries: hostToken cannot dispatch GM-only action
    const forbiddenGmRes = await fetch(`${base}/api/lan/rooms/${roomId}/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hostToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: { type: 'GM_REVEAL_SOLUTION' } })
    });
    expect(forbiddenGmRes.status).toBe(403);

    // Wrong GM PIN rejected (401); valid GM PIN grants token
    const badPinRes = await fetch(`${base}/api/lan/rooms/${roomId}/gm/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' })
    });
    expect(badPinRes.status).toBe(401);

    const goodPinRes = await fetch(`${base}/api/lan/rooms/${roomId}/gm/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1234' })
    });
    expect(goodPinRes.status).toBe(200);
    const { token: gmToken } = (await goodPinRes.json()) as { token: string };

    // GM token can fetch locked asset (200)
    const gmLockedRes = await fetch(
      `${base}/api/lan/rooms/${roomId}/assets/assets/evidence/locked.png`,
      { headers: { Authorization: `Bearer ${gmToken}` } }
    );
    expect(gmLockedRes.status).toBe(200);

    // GM token cannot dispatch team action
    const forbiddenTeamRes = await fetch(`${base}/api/lan/rooms/${roomId}/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: { type: 'ASK_BASIC_QA', suspectId: 'S-01', qaIndex: 0 } })
    });
    expect(forbiddenTeamRes.status).toBe(403);

    // Subscribe to player SSE and verify sticky note + spotlight arrive live
    const sseChunks: string[] = [];
    const sseEnded = new Promise<void>((resolve) => {
      const sseReq = http.get(
        `${base}/api/lan/rooms/${roomId}/events?role=player&clientId=test-phone`,
        (res) => {
          expect(res.statusCode).toBe(200);
          res.setEncoding('utf-8');
          res.on('data', (chunk: string) => {
            sseChunks.push(chunk);
            const joined = sseChunks.join('');
            if (joined.includes('Телефона Игрока') && joined.includes('"kind":"evidence"')) {
              sseReq.destroy();
              resolve();
            }
          });
        }
      );
    });

    // Give subscriber a brief moment to register, then post sticky note & spotlight
    await new Promise((r) => setTimeout(r, 40));

    const stickyRes = await fetch(`${base}/api/lan/rooms/${roomId}/sticky-note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Заметка с Телефона Игрока', author: 'Алиса', color: 'mint' })
    });
    expect(stickyRes.status).toBe(201);

    // Spotlight rejects locked evidence (403) and allows open evidence (200)
    const lockedSpotlightRes = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ spotlight: { kind: 'evidence', id: 'EV-LOCKED', setAt: 1, by: 'gm' } })
    });
    expect(lockedSpotlightRes.status).toBe(403);

    const openSpotlightRes = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ spotlight: { kind: 'evidence', id: 'EV-OPEN', setAt: 1, by: 'gm' } })
    });
    expect(openSpotlightRes.status).toBe(200);

    await sseEnded;

    // Host can unlock code evidence, then spotlight/assets allow EV-LOCKED
    const unlockRes = await fetch(`${base}/api/lan/rooms/${roomId}/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hostToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: { type: 'SUBMIT_ACCESS_CODE', evidenceId: 'EV-LOCKED', code: 'KEY-77' } })
    });
    expect(unlockRes.status).toBe(200);
    const unlockedPayload = (await unlockRes.json()) as { applied: boolean; openedDelta: number };
    expect(unlockedPayload.applied).toBe(true);
    expect(unlockedPayload.openedDelta).toBe(1);

    const nowOpenRes = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/evidence/locked.png`);
    expect(nowOpenRes.status).toBe(200);

    // Delete room cleans up completely
    const delRes = await fetch(`${base}/api/lan/rooms/${roomId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${hostToken}` }
    });
    expect(delRes.status).toBe(200);
    expect(srv.getRoomCount()).toBe(0);

    const afterDel = await fetch(`${base}/api/lan/rooms/${roomId}/player`);
    expect(afterDel.status).toBe(404);
  });

  it('isolates materials during briefing, starts everyone simultaneously via GM, and toggles evidence tags', async () => {
    const srv = await startTestServer();
    const base = `http://127.0.0.1:${srv.port}`;

    const scenario = createLanFixtureScenario();
    const pinHash = await hashPin('1234', 'ses-briefing-test');
    const session = createInitialSession({
      sessionId: 'ses-briefing-test',
      storageKey: 'pkg::ses-briefing-test',
      scenario,
      soloMode: false,
      gmPinHash: pinHash,
      now: 1000
    });
    expect(session.status).toBe('briefing');

    const createRes = await fetch(`${base}/api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario, session })
    });
    expect(createRes.status).toBe(201);
    const { roomId, hostToken } = (await createRes.json()) as {
      roomId: string;
      hostToken: string;
    };

    const archiveBytes = await buildArchiveBytes(scenario);
    const uploadRes = await fetch(`${base}/api/lan/rooms/${roomId}/archive`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${hostToken}`,
        'Content-Type': 'application/zip'
      },
      body: archiveBytes
    });
    expect(uploadRes.status).toBe(200);

    // During briefing: /player keeps briefing text but hides all evidence, suspects, and board items
    const briefingRes = await fetch(`${base}/api/lan/rooms/${roomId}/player`);
    expect(briefingRes.status).toBe(200);
    const briefingJson = (await briefingRes.json()) as {
      playerView: {
        status: string;
        briefing: string;
        openEvidence: unknown[];
        codeLockedSlots: unknown[];
        suspects: unknown[];
        interrogationLog: unknown[];
        investigationBoard: { nodes: unknown[]; links: unknown[]; notes: unknown[] };
      };
    };
    expect(briefingJson.playerView.status).toBe('briefing');
    expect(briefingJson.playerView.briefing).toBe(scenario.passport.briefing);
    expect(briefingJson.playerView.openEvidence).toHaveLength(0);
    expect(briefingJson.playerView.codeLockedSlots).toHaveLength(0);
    expect(briefingJson.playerView.suspects).toHaveLength(0);
    expect(briefingJson.playerView.interrogationLog).toHaveLength(0);
    expect(briefingJson.playerView.investigationBoard.nodes).toHaveLength(0);

    // During briefing: portrait and audio assets return 403 for players
    const portraitDuringBriefing = await fetch(
      `${base}/api/lan/rooms/${roomId}/assets/assets/portraits/s01.png`
    );
    expect(portraitDuringBriefing.status).toBe(403);
    const audioDuringBriefing = await fetch(
      `${base}/api/lan/rooms/${roomId}/assets/assets/audio/open.mp3`
    );
    expect(audioDuringBriefing.status).toBe(403);

    // During briefing: sticky-note and evidence-tag endpoints return 409
    const noteBeforeStart = await fetch(`${base}/api/lan/rooms/${roomId}/sticky-note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Рано' })
    });
    expect(noteBeforeStart.status).toBe(409);

    const tagBeforeStart = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-OPEN', tag: 'important' })
    });
    expect(tagBeforeStart.status).toBe(409);

    const boardBeforeStart = await fetch(`${base}/api/lan/rooms/${roomId}/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: { nodes: [], links: [], notes: [] } })
    });
    expect(boardBeforeStart.status).toBe(409);

    // Connect player SSE before GM starts the party
    const sseChunks: string[] = [];
    let reqRef: http.ClientRequest | null = null;
    const waitForActiveAndTag = new Promise<void>((resolve) => {
      let sawActive = false;
      reqRef = http.get(
        `${base}/api/lan/rooms/${roomId}/events?role=player&clientId=briefing-phone`,
        (res) => {
          expect(res.statusCode).toBe(200);
          res.setEncoding('utf-8');
          res.on('data', (chunk: string) => {
            sseChunks.push(chunk);
            const joined = sseChunks.join('');
            if (!sawActive && joined.includes('"status":"active"') && joined.includes('EV-OPEN') && joined.includes('S-01')) {
              sawActive = true;
            }
            if (sawActive && joined.includes('"tags":["important"]')) {
              reqRef?.destroy();
              resolve();
            }
          });
        }
      );
    });

    await new Promise((r) => setTimeout(r, 40));

    // GM authenticates and triggers GM_TIMER_TOGGLE to launch the game for everyone
    const pinRes = await fetch(`${base}/api/lan/rooms/${roomId}/gm/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1234' })
    });
    expect(pinRes.status).toBe(200);
    const { token: gmToken } = (await pinRes.json()) as { token: string };

    const startRes = await fetch(`${base}/api/lan/rooms/${roomId}/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: { type: 'GM_TIMER_TOGGLE' } })
    });
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as {
      applied: boolean;
      playerView: { status: string; openEvidence: Array<{ id: string }>; suspects: Array<{ id: string }> };
    };
    expect(startJson.applied).toBe(true);
    expect(startJson.playerView.status).toBe('active');
    expect(startJson.playerView.openEvidence.some((e) => e.id === 'EV-OPEN')).toBe(true);
    expect(startJson.playerView.suspects.some((s) => s.id === 'S-01')).toBe(true);

    // Active state: toggle 'important' on EV-OPEN (200), verify invalid/locked rejections, toggle off
    const tagOnRes = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-OPEN', tag: 'important' })
    });
    expect(tagOnRes.status).toBe(200);
    expect(await tagOnRes.json()).toMatchObject({ ok: true, tags: ['important'] });

    await waitForActiveAndTag;

    const invalidTagRes = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-OPEN', tag: 'bogus_tag' })
    });
    expect(invalidTagRes.status).toBe(400);

    const lockedTagRes = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-LOCKED', tag: 'checked' })
    });
    expect(lockedTagRes.status).toBe(403);

    const futureTagRes = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-ACT2', tag: 'checked' })
    });
    expect(futureTagRes.status).toBe(403);

    // Toggling another status replaces the previous status (single-select)
    const tagReplaceRes = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-OPEN', tag: 'checked' })
    });
    expect(tagReplaceRes.status).toBe(200);
    expect(await tagReplaceRes.json()).toMatchObject({ ok: true, tags: ['checked'] });

    const tagOffRes = await fetch(`${base}/api/lan/rooms/${roomId}/evidence-tag`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evidenceId: 'EV-OPEN', tag: 'checked' })
    });
    expect(tagOffRes.status).toBe(200);
    expect(await tagOffRes.json()).toMatchObject({ ok: true, tags: [] });

    // Collaborative /board endpoint accepts open evidence and strips locked evidence
    const boardRes = await fetch(`${base}/api/lan/rooms/${roomId}/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        board: {
          nodes: [
            { key: 'ev:EV-OPEN', kind: 'evidence', refId: 'EV-OPEN', x: 100, y: 120, rotation: 0, zIndex: 1 },
            { key: 'ev:EV-LOCKED', kind: 'evidence', refId: 'EV-LOCKED', x: 300, y: 120, rotation: 0, zIndex: 2 }
          ],
          links: [],
          notes: []
        }
      })
    });
    expect(boardRes.status).toBe(200);

    const afterBoardPlayer = (await (await fetch(`${base}/api/lan/rooms/${roomId}/player`)).json()) as {
      playerView: { investigationBoard: { nodes: Array<{ refId: string }> } };
    };
    expect(afterBoardPlayer.playerView.investigationBoard.nodes.map((n) => n.refId)).toEqual(['EV-OPEN']);

    const clearBoardRes = await fetch(`${base}/api/lan/rooms/${roomId}/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clear: true })
    });
    expect(clearBoardRes.status).toBe(200);

    const clearedPlayer = (await (await fetch(`${base}/api/lan/rooms/${roomId}/player`)).json()) as {
      playerView: { investigationBoard: { nodes: unknown[] } };
    };
    expect(clearedPlayer.playerView.investigationBoard.nodes).toHaveLength(0);
  });

  it('serves briefing image during briefing, blocks finale image until revealed, and enforces player spotlight permissions & cooldown', async () => {
    const srv = await startTestServer();
    const base = `http://127.0.0.1:${srv.port}`;

    const scenario = createLanFixtureScenario();
    scenario.passport.briefing_image_src = 'assets/briefing.png';
    scenario.finale.finale_image_src = 'assets/finale.png';

    const pinHash = await hashPin('1234', 'ses-spotlight-test');
    const session = createInitialSession({
      sessionId: 'ses-spotlight-test',
      storageKey: 'pkg::ses-spot',
      scenario,
      soloMode: false,
      gmPinHash: pinHash,
      now: 1000
    });

    const createRes = await fetch(`${base}/api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario, session })
    });
    expect(createRes.status).toBe(201);
    const { roomId, hostToken, allowPlayerSpotlight } = (await createRes.json()) as {
      roomId: string;
      hostToken: string;
      allowPlayerSpotlight: boolean;
    };
    expect(allowPlayerSpotlight).toBe(true);

    const zip = new JSZip();
    zip.file('case.json', JSON.stringify(scenario));
    zip.file('assets/briefing.png', Buffer.from([137, 80, 78, 71, 1, 1]));
    zip.file('assets/finale.png', Buffer.from([137, 80, 78, 71, 2, 2]));
    zip.file('assets/audio/open.mp3', Buffer.from('012345', 'utf-8'));
    zip.file('assets/evidence/locked.png', Buffer.from([137, 80, 78, 71, 3, 3]));
    zip.file('assets/evidence/act2.png', Buffer.from([137, 80, 78, 71, 4, 4]));
    zip.file('assets/portraits/s01.png', Buffer.from([137, 80, 78, 71, 5, 5]));
    const zipBlob = await zip.generateAsync({ type: 'blob' });

    const uploadRes = await fetch(`${base}/api/lan/rooms/${roomId}/archive`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${hostToken}`,
        'Content-Type': 'application/zip'
      },
      body: zipBlob
    });
    expect(uploadRes.status).toBe(200);

    // During briefing: briefing_image_src is accessible (200), finale_image_src is blocked (403)
    const briefingImgRes = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/briefing.png`);
    expect(briefingImgRes.status).toBe(200);
    const finaleBeforeReveal = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/finale.png`);
    expect(finaleBeforeReveal.status).toBe(403);

    // During briefing: player spotlight returns 403
    const spotDuringBriefing = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spotlight: { kind: 'evidence', id: 'EV-OPEN', setAt: 1, by: 'player' } })
    });
    expect(spotDuringBriefing.status).toBe(403);

    // Auth GM & start game
    const pinRes = await fetch(`${base}/api/lan/rooms/${roomId}/gm/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '1234' })
    });
    const { token: gmToken } = (await pinRes.json()) as { token: string };
    await fetch(`${base}/api/lan/rooms/${roomId}/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: { type: 'GM_TIMER_TOGGLE' } })
    });

    // Finale image still blocked (403) while active
    const finaleWhileActive = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/finale.png`);
    expect(finaleWhileActive.status).toBe(403);

    // Player cannot spotlight locked evidence (403)
    const playerSpotLocked = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spotlight: { kind: 'evidence', id: 'EV-LOCKED', setAt: 1, by: 'player' } })
    });
    expect(playerSpotLocked.status).toBe(403);

    // Player spotlights open evidence (200) -> immediate 2nd attempt hits 429 anti-spam cooldown
    const playerSpotOpen = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spotlight: { kind: 'evidence', id: 'EV-OPEN', setAt: 1, by: 'player', byLabel: 'Борис' }
      })
    });
    expect(playerSpotOpen.status).toBe(200);
    const spotPayload = (await playerSpotOpen.json()) as {
      spotlight: { by: string; byLabel?: string; id: string };
    };
    expect(spotPayload.spotlight).toMatchObject({ by: 'player', byLabel: 'Борис', id: 'EV-OPEN' });

    const playerSpotCooldown = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spotlight: { kind: 'suspect', id: 'S-01', setAt: 2, by: 'player' } })
    });
    expect(playerSpotCooldown.status).toBe(429);

    // GM disables player spotlight via POST /settings -> player requests now return 403
    const disableRes = await fetch(`${base}/api/lan/rooms/${roomId}/settings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ allowPlayerSpotlight: false })
    });
    expect(disableRes.status).toBe(200);
    expect(await disableRes.json()).toEqual({ allowPlayerSpotlight: false });

    const spotWhenDisabled = await fetch(`${base}/api/lan/rooms/${roomId}/spotlight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spotlight: { kind: 'evidence', id: 'EV-OPEN', setAt: 3, by: 'player' } })
    });
    expect(spotWhenDisabled.status).toBe(403);

    // GM reveals solution -> finale_image_src becomes accessible (200)
    await fetch(`${base}/api/lan/rooms/${roomId}/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gmToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: { type: 'GM_REVEAL_SOLUTION' } })
    });
    const finaleAfterReveal = await fetch(`${base}/api/lan/rooms/${roomId}/assets/assets/finale.png`);
    expect(finaleAfterReveal.status).toBe(200);
  });
});
