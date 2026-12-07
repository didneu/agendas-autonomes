import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_NAME, APP_VERSION } from './logic.ts';
import {
  LOGO_VIEWPORT_MARGIN_PX,
  MOUSE_TRIGGER_PROXIMITY_PX,
  TOUCH_TRIGGER_PROXIMITY_PX,
  computeDistancePointToRect,
  isPointerWithinLogoProximity,
  shouldSuppressEscapeForHeaderState,
  computeLogoViewportBounds,
  clampLogoToViewport,
  computeSmartEvasionVector,
  computeFollowingTooltipPlacement,
  formatPlayfulLogoTooltipText,
  createInitialEscapePhysicsState,
  stepLogoEscapePhysics,
  type RectLike,
} from './playfulLogoEscape.ts';

test('Phase 6 Objectif 03 — détection de proximité immédiate autour de #brand-logo (souris et tactile)', () => {
  const logoRect: RectLike = { left: 12, top: 18, width: 30, height: 30 };

  // Point éloigné : hors de portée
  assert.equal(computeDistancePointToRect(120, 120, logoRect) > 80, true);
  assert.equal(isPointerWithinLogoProximity(120, 120, logoRect, MOUSE_TRIGGER_PROXIMITY_PX), false);

  // Approche frôlant le bord droit à 15px (< 18px) : déclenchement avant d'atteindre le bouton
  assert.equal(computeDistancePointToRect(57, 33, logoRect), 15);
  assert.equal(isPointerWithinLogoProximity(57, 33, logoRect, MOUSE_TRIGGER_PROXIMITY_PX), true);

  // Approche diagonale (dx=12, dy=9 => dist=15)
  assert.equal(computeDistancePointToRect(54, 57, logoRect), 15);
  assert.equal(isPointerWithinLogoProximity(54, 57, logoRect, MOUSE_TRIGGER_PROXIMITY_PX), true);

  // Approche tactile à 22px : hors seuil souris (18px) mais dans le seuil tactile (24px)
  assert.equal(isPointerWithinLogoProximity(64, 33, logoRect, MOUSE_TRIGGER_PROXIMITY_PX), false);
  assert.equal(isPointerWithinLogoProximity(64, 33, logoRect, TOUCH_TRIGGER_PROXIMITY_PX), true);

  // Point déjà à l'intérieur : distance nulle
  assert.equal(computeDistancePointToRect(25, 30, logoRect), 0);
});

test('Phase 6 Objectif 03 — préservation stricte du glisser-déposer d’en-tête et de l’appui long direct', () => {
  const baseIdle = {
    isDndDragging: false,
    isHeaderDndActive: false,
    isLogoMenuDragging: false,
    isLogoDraggableAttr: false,
    directLogoPressActive: false,
    hasOpenModalWhenIdle: false,
    mode: 'idle' as const,
  };

  assert.equal(shouldSuppressEscapeForHeaderState(baseIdle), false);
  assert.equal(shouldSuppressEscapeForHeaderState({ ...baseIdle, isDndDragging: true }), true);
  assert.equal(shouldSuppressEscapeForHeaderState({ ...baseIdle, isHeaderDndActive: true }), true);
  assert.equal(shouldSuppressEscapeForHeaderState({ ...baseIdle, isLogoMenuDragging: true }), true);
  assert.equal(shouldSuppressEscapeForHeaderState({ ...baseIdle, isLogoDraggableAttr: true }), true);
  assert.equal(shouldSuppressEscapeForHeaderState({ ...baseIdle, directLogoPressActive: true }), true);
  assert.equal(shouldSuppressEscapeForHeaderState({ ...baseIdle, hasOpenModalWhenIdle: true }), true);
});

test('Phase 6 Objectif 03 — vecteur d’esquive intelligent et contournement anti-blocage dans le coin supérieur gauche', () => {
  // En plein centre de l'écran : répulsion radiale directe à l'opposé du curseur
  const centerRect: RectLike = { left: 500, top: 400, width: 30, height: 30 };
  const freeVec = computeSmartEvasionVector({
    logoRect: centerRect,
    pointer: { x: 460, y: 415 }, // curseur à gauche -> fuite vers la droite (+X)
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.ok(freeVec.x > 0.9, `Attendu fuite franche vers +X, obtenu ${freeVec.x}`);
  assert.ok(Math.abs(Math.hypot(freeVec.x, freeVec.y) - 1) < 1e-6);

  // Dans le coin supérieur gauche d'origine (12, 18) avec curseur arrivant d'en bas à droite (48, 52) :
  // au lieu de s'écraser dans le mur (0, 0), le vecteur glisse tangentiellement vers l'espace libre (+X ou +Y)
  const cornerRect: RectLike = { left: 12, top: 18, width: 30, height: 30 };
  const cornerVec = computeSmartEvasionVector({
    logoRect: cornerRect,
    pointer: { x: 48, y: 52 },
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.ok(Math.abs(Math.hypot(cornerVec.x, cornerVec.y) - 1) < 1e-6);
  assert.ok(
    cornerVec.x > 0.25 || cornerVec.y > 0.25,
    `Le logo ne doit pas s'enfermer dans le coin haut-gauche : (${cornerVec.x.toFixed(3)}, ${cornerVec.y.toFixed(3)})`
  );
});

test('Phase 6 Objectif 03 — infobulle amusante dynamique (APP_NAME + APP_VERSION) et placement auto 4 côtés 100 % lisible', () => {
  for (let i = 0; i < 4; i++) {
    const label = formatPlayfulLogoTooltipText(APP_NAME, APP_VERSION, i);
    assert.ok(label.includes('Mes Agendas Autonomes'), `Variante ${i} doit inclure le nom de l'application`);
    assert.ok(label.includes(`v${APP_VERSION}`), `Variante ${i} doit inclure la version courante v${APP_VERSION}`);
  }

  const vw = 1280;
  const vh = 800;
  const tipW = 240;
  const tipH = 38;
  const edge = 8;

  // 1. Près du bord supérieur -> bascule en dessous ('bottom')
  const topRes = computeFollowingTooltipPlacement({
    logoRect: { left: 400, top: 12, width: 30, height: 30 },
    tooltipWidth: tipW,
    tooltipHeight: tipH,
    viewportWidth: vw,
    viewportHeight: vh,
    edgeMarginPx: edge,
  });
  assert.equal(topRes.placement, 'bottom');
  assert.ok(topRes.left >= edge && topRes.left + tipW <= vw - edge);
  assert.ok(topRes.top >= edge && topRes.top + tipH <= vh - edge);

  // 2. Près du bord inférieur -> bascule au-dessus ('top')
  const bottomRes = computeFollowingTooltipPlacement({
    logoRect: { left: 400, top: vh - 42, width: 30, height: 30 },
    tooltipWidth: tipW,
    tooltipHeight: tipH,
    viewportWidth: vw,
    viewportHeight: vh,
    edgeMarginPx: edge,
  });
  assert.equal(bottomRes.placement, 'top');
  assert.ok(bottomRes.top + tipH <= vh - 42);

  // 3. Près du bord gauche à mi-hauteur -> bascule à droite ('right')
  const leftRes = computeFollowingTooltipPlacement({
    logoRect: { left: 10, top: 360, width: 30, height: 30 },
    tooltipWidth: tipW,
    tooltipHeight: tipH,
    viewportWidth: vw,
    viewportHeight: vh,
    edgeMarginPx: edge,
  });
  assert.equal(leftRes.placement, 'right');
  assert.ok(leftRes.left >= 40);

  // 4. Près du bord droit à mi-hauteur -> bascule à gauche ('left')
  const rightRes = computeFollowingTooltipPlacement({
    logoRect: { left: vw - 40, top: 360, width: 30, height: 30 },
    tooltipWidth: tipW,
    tooltipHeight: tipH,
    viewportWidth: vw,
    viewportHeight: vh,
    edgeMarginPx: edge,
  });
  assert.equal(rightRes.placement, 'left');
  assert.ok(rightRes.left + tipW <= vw - 40);

  // 5. Maintien strict dans l'écran même sur les 4 coins extrêmes en format mobile étroit (360x640)
  const corners: RectLike[] = [
    { left: 8, top: 8, width: 28, height: 28 },
    { left: 324, top: 8, width: 28, height: 28 },
    { left: 8, top: 604, width: 28, height: 28 },
    { left: 324, top: 604, width: 28, height: 28 },
  ];
  for (const c of corners) {
    const p = computeFollowingTooltipPlacement({
      logoRect: c,
      tooltipWidth: 260,
      tooltipHeight: 44,
      viewportWidth: 360,
      viewportHeight: 640,
      edgeMarginPx: 8,
    });
    assert.ok(p.left >= 8 && p.left + 260 <= 360 - 8, `Débordement X en coin: left=${p.left}`);
    assert.ok(p.top >= 8 && p.top + 44 <= 640 - 8, `Débordement Y en coin: top=${p.top}`);
  }
});

test('Phase 6 Objectif 03 — promenade continue bornée à l’écran, esquive dynamique, retour exact à l’origine et ré-esquive en cours de retour', () => {
  let seed = 42;
  const deterministicRng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  const vw = 1024;
  const vh = 768;
  const originRect: RectLike = { left: 12, top: 18, width: 30, height: 30 };
  const bounds = computeLogoViewportBounds(vw, vh, originRect.width, originRect.height, LOGO_VIEWPORT_MARGIN_PX);

  let state = createInitialEscapePhysicsState({
    originRect,
    pointer: { x: 46, y: 34 },
    viewportWidth: vw,
    viewportHeight: vh,
    random: deterministicRng,
  });
  assert.equal(state.mode, 'escaping');

  // 1. 400 frames de fuite + promenade aléatoire : ne sort JAMAIS des bornes visibles et reste toujours mobile
  let totalTravel = 0;
  for (let frame = 0; frame < 400; frame++) {
    const pointer =
      frame < 60
        ? { x: state.x + 22, y: state.y + 18, kind: 'mouse' as const }
        : null;
    const next = stepLogoEscapePhysics(state, {
      dt: 1 / 60,
      viewportWidth: vw,
      viewportHeight: vh,
      originX: originRect.left,
      originY: originRect.top,
      pointer,
      random: deterministicRng,
    });
    totalTravel += Math.hypot(next.x - state.x, next.y - state.y);
    assert.ok(next.x >= bounds.minX - 1e-6 && next.x <= bounds.maxX + 1e-6, `Hors bornes X: ${next.x}`);
    assert.ok(next.y >= bounds.minY - 1e-6 && next.y <= bounds.maxY + 1e-6, `Hors bornes Y: ${next.y}`);
    assert.ok(Math.hypot(next.vx, next.vy) > 20, 'La vitesse doit rester douce et continue');
    state = next;
  }
  assert.ok(totalTravel > 300, 'Le logo doit parcourir activement la fenêtre pendant sa fuite');

  // 2. Déclenchement du retour vers l'origine, puis frôlement du curseur à mi-chemin -> reprise immédiate de la fuite
  state = { ...state, mode: 'returning', x: 320, y: 260 };
  for (let i = 0; i < 20; i++) {
    state = stepLogoEscapePhysics(state, {
      dt: 1 / 60,
      viewportWidth: vw,
      viewportHeight: vh,
      originX: originRect.left,
      originY: originRect.top,
      pointer: null,
      random: deterministicRng,
    });
  }
  assert.equal(state.mode, 'returning');
  assert.ok(state.x < 320 && state.y < 260, 'Le logo doit progresser vers son origine');

  // Le curseur revient frôler le logo pendant son retour -> bascule fluide en mode 'escaping'
  state = stepLogoEscapePhysics(state, {
    dt: 1 / 60,
    viewportWidth: vw,
    viewportHeight: vh,
    originX: originRect.left,
    originY: originRect.top,
    pointer: { x: state.x + 8, y: state.y + 8, kind: 'mouse' },
    random: deterministicRng,
  });
  assert.equal(state.mode, 'escaping');

  // 3. Retour complet sans interruption jusqu'à la position initiale exacte -> mode 'idle'
  state = { ...state, mode: 'returning' };
  let guardFrames = 0;
  while (state.mode !== 'idle' && guardFrames < 900) {
    state = stepLogoEscapePhysics(state, {
      dt: 1 / 60,
      viewportWidth: vw,
      viewportHeight: vh,
      originX: originRect.left,
      originY: originRect.top,
      pointer: null,
      random: deterministicRng,
    });
    guardFrames++;
  }
  assert.equal(state.mode, 'idle', `Le logo doit retrouver son état 'idle' (atteint en ${guardFrames} frames)`);
  assert.equal(state.x, originRect.left);
  assert.equal(state.y, originRect.top);
  assert.equal(state.vx, 0);
  assert.equal(state.vy, 0);

  // Clamp utilitaire sur petit écran
  const clamped = clampLogoToViewport({ x: -50, y: 9999 }, bounds);
  assert.deepEqual(clamped, { x: bounds.minX, y: bounds.maxY });
});
