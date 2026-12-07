/**
 * @file playfulLogoEscape.ts
 * @description Comportement ludique et découplé de fuite du logo d'en-tête (`#brand-logo`,
 * `data-menu-item-id="hdr-logo"`) avec infobulle suiveuse dynamique et préservation stricte
 * du glisser-déposer de réorganisation de l'en-tête (v1.8.0.8).
 */

import { APP_NAME, APP_VERSION } from './logic.ts';

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ActivePointerInput extends Point2D {
  kind: 'mouse' | 'touch';
}

export type PlayfulLogoMode = 'idle' | 'escaping' | 'returning';

export type PlayfulTooltipPlacement = 'bottom' | 'top' | 'right' | 'left';

export interface LogoViewportBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface FollowingTooltipPlacementResult {
  left: number;
  top: number;
  placement: PlayfulTooltipPlacement;
}

export interface LogoEscapePhysicsState {
  mode: PlayfulLogoMode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  wanderAngle: number;
  wanderTurnRate: number;
  wanderTurnTarget: number;
  wanderTimerSec: number;
  logoWidth: number;
  logoHeight: number;
}

export interface StepLogoEscapePhysicsParams {
  dt: number;
  viewportWidth: number;
  viewportHeight: number;
  originX: number;
  originY: number;
  pointer: ActivePointerInput | null;
  viewportMarginPx?: number;
  evadeRadiusPx?: number;
  retriggerProximityPx?: number;
  random?: () => number;
}

export interface EscapeSuppressionContext {
  isDndDragging: boolean;
  isHeaderDndActive: boolean;
  isLogoMenuDragging: boolean;
  isLogoDraggableAttr: boolean;
  directLogoPressActive: boolean;
  hasOpenModalWhenIdle: boolean;
  isLowPowerMode?: boolean;
  isDocumentHidden?: boolean;
  mode: PlayfulLogoMode;
}

export const LOGO_VIEWPORT_MARGIN_PX = 10;
export const MOUSE_TRIGGER_PROXIMITY_PX = 18;
export const TOUCH_TRIGGER_PROXIMITY_PX = 24;
export const RETURN_RETRIGGER_PROXIMITY_PX = 24;
export const ACTIVE_EVADE_RADIUS_PX = 140;
export const MIN_POINTER_CLEARANCE_PX = 16;

export const BASE_CRUISE_SPEED_PX_S = 78;
export const MAX_EVADE_SPEED_PX_S = 290;
export const RETURN_MAX_SPEED_PX_S = 125;
export const ORIGIN_ARRIVAL_EPSILON_PX = 0.75;

const PLAYFUL_MESSAGE_TEMPLATES: ReadonlyArray<(appLabel: string) => string> = [
  (appLabel) => `Hihi, raté ! On ne m'attrape pas si vite 😄 — ${appLabel}`,
  (appLabel) => `Hop là ! Je prends mes jambes à mon cou 🏃 — ${appLabel}`,
  (appLabel) => `Petite escapade en liberté sur l'écran ✨ — ${appLabel}`,
  (appLabel) => `Trop lent ! Ce logo adore jouer à chat 🐾 — ${appLabel}`,
];

/**
 * Construit le texte ludique de l'infobulle suiveuse incluant dynamiquement
 * le nom de l'application et son numéro de version courant.
 */
export function formatPlayfulLogoTooltipText(
  appName: string = APP_NAME,
  appVersion: string = APP_VERSION,
  variantIndex = 0
): string {
  const safeName = String(appName || APP_NAME).trim() || APP_NAME;
  const rawVer = String(appVersion || APP_VERSION).trim().replace(/^v/i, '') || APP_VERSION;
  const appLabel = `${safeName} v${rawVer}`;
  const idx =
    ((Math.trunc(Number(variantIndex) || 0) % PLAYFUL_MESSAGE_TEMPLATES.length) +
      PLAYFUL_MESSAGE_TEMPLATES.length) %
    PLAYFUL_MESSAGE_TEMPLATES.length;
  return PLAYFUL_MESSAGE_TEMPLATES[idx](appLabel);
}

/**
 * Distance euclidienne minimale entre un point (px, py) et une boîte englobante.
 * Vaut 0 lorsque le point se trouve sur le bord ou à l'intérieur de la boîte.
 */
export function computeDistancePointToRect(px: number, py: number, rect: RectLike): number {
  const right = rect.left + Math.max(0, rect.width);
  const bottom = rect.top + Math.max(0, rect.height);
  const dx = px < rect.left ? rect.left - px : px > right ? px - right : 0;
  const dy = py < rect.top ? rect.top - py : py > bottom ? py - bottom : 0;
  return Math.hypot(dx, dy);
}

/**
 * Indique si le pointeur / doigt se situe dans le rayon immédiat de détection autour du logo.
 */
export function isPointerWithinLogoProximity(
  px: number,
  py: number,
  rect: RectLike,
  proximityRadiusPx: number = MOUSE_TRIGGER_PROXIMITY_PX
): boolean {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
  const radius = Math.max(0, Number(proximityRadiusPx) || 0);
  return computeDistancePointToRect(px, py, rect) <= radius;
}

/**
 * Détermine si la fuite du logo doit être bloquée pour préserver le glisser-déposer d'en-tête
 * ou un appui long direct sur `#brand-logo`.
 */
export function shouldSuppressEscapeForHeaderState(ctx: EscapeSuppressionContext): boolean {
  if (
    ctx.isDndDragging ||
    ctx.isHeaderDndActive ||
    ctx.isLogoMenuDragging ||
    ctx.isLogoDraggableAttr ||
    ctx.directLogoPressActive ||
    ctx.isLowPowerMode ||
    ctx.isDocumentHidden
  ) {
    return true;
  }
  if (ctx.mode === 'idle' && ctx.hasOpenModalWhenIdle) {
    return true;
  }
  return false;
}

/**
 * Calcule les bornes visibles du viewport dans lesquelles le logo doit rester confiné.
 */
export function computeLogoViewportBounds(
  viewportWidth: number,
  viewportHeight: number,
  logoWidth: number,
  logoHeight: number,
  marginPx: number = LOGO_VIEWPORT_MARGIN_PX
): LogoViewportBounds {
  const vw = Math.max(64, Number(viewportWidth) || 320);
  const vh = Math.max(64, Number(viewportHeight) || 320);
  const lw = Math.max(12, Number(logoWidth) || 30);
  const lh = Math.max(12, Number(logoHeight) || 30);
  const margin = Math.max(0, Math.min(Number(marginPx) || 0, Math.floor(Math.min(vw - lw, vh - lh) / 2)));
  const minX = Math.max(0, margin);
  const minY = Math.max(0, margin);
  const maxX = Math.max(minX, vw - lw - minX);
  const maxY = Math.max(minY, vh - lh - minY);
  return { minX, maxX, minY, maxY };
}

/**
 * Maintient une position dans les bornes visibles du viewport.
 */
export function clampLogoToViewport(pos: Point2D, bounds: LogoViewportBounds): Point2D {
  return {
    x: Math.min(Math.max(pos.x, bounds.minX), bounds.maxX),
    y: Math.min(Math.max(pos.y, bounds.minY), bounds.maxY),
  };
}

/**
 * Calcule un vecteur unitaire d'esquive intelligent qui éloigne le logo du pointeur
 * tout en contournant souplement les bords et les coins de l'écran (anti-blocage en coin).
 */
export function computeSmartEvasionVector(params: {
  logoRect: RectLike;
  pointer: Point2D;
  viewportWidth: number;
  viewportHeight: number;
  marginPx?: number;
}): Point2D {
  const { logoRect, pointer, viewportWidth, viewportHeight } = params;
  const bounds = computeLogoViewportBounds(
    viewportWidth,
    viewportHeight,
    logoRect.width,
    logoRect.height,
    params.marginPx ?? LOGO_VIEWPORT_MARGIN_PX
  );

  const cx = logoRect.left + logoRect.width * 0.5;
  const cy = logoRect.top + logoRect.height * 0.5;
  const viewCenterX = Math.max(64, viewportWidth) * 0.5;
  const viewCenterY = Math.max(64, viewportHeight) * 0.5;

  let rx = cx - pointer.x;
  let ry = cy - pointer.y;
  let rLen = Math.hypot(rx, ry);

  // Si le pointeur est exactement centré sur le logo, fuir vers le centre ouvert de l'écran
  if (rLen < 1e-4) {
    rx = viewCenterX - cx;
    ry = viewCenterY - cy;
    rLen = Math.hypot(rx, ry);
    if (rLen < 1e-4) {
      return { x: 0.70710678, y: 0.70710678 };
    }
  }

  const ux = rx / rLen;
  const uy = ry / rLen;

  // Détection de proximité des murs vers lesquels la répulsion directe pousserait le logo
  const wallProbePx = 68;
  const pushIntoLeft = ux < 0 ? Math.max(0, 1 - (logoRect.left - bounds.minX) / wallProbePx) * -ux : 0;
  const pushIntoRight = ux > 0 ? Math.max(0, 1 - (bounds.maxX - logoRect.left) / wallProbePx) * ux : 0;
  const pushIntoTop = uy < 0 ? Math.max(0, 1 - (logoRect.top - bounds.minY) / wallProbePx) * -uy : 0;
  const pushIntoBottom = uy > 0 ? Math.max(0, 1 - (bounds.maxY - logoRect.top) / wallProbePx) * uy : 0;

  const wallTrapFactor = Math.min(
    1,
    Math.hypot(Math.max(pushIntoLeft, pushIntoRight), Math.max(pushIntoTop, pushIntoBottom))
  );

  if (wallTrapFactor <= 0.02) {
    return { x: ux, y: uy };
  }

  // Choisir la tangente perpendiculaire qui ouvre vers l'espace libre du viewport
  const openX = viewCenterX - cx;
  const openY = viewCenterY - cy;
  const t1x = -uy;
  const t1y = ux;
  const t2x = uy;
  const t2y = -ux;
  const dot1 = t1x * openX + t1y * openY;
  const dot2 = t2x * openX + t2y * openY;
  const tx = dot1 >= dot2 ? t1x : t2x;
  const ty = dot1 >= dot2 ? t1y : t2y;

  // Poussée douce depuis les murs proches + glissement tangentiel
  const inwardWallX =
    (logoRect.left - bounds.minX < wallProbePx ? 1 - (logoRect.left - bounds.minX) / wallProbePx : 0) -
    (bounds.maxX - logoRect.left < wallProbePx ? 1 - (bounds.maxX - logoRect.left) / wallProbePx : 0);
  const inwardWallY =
    (logoRect.top - bounds.minY < wallProbePx ? 1 - (logoRect.top - bounds.minY) / wallProbePx : 0) -
    (bounds.maxY - logoRect.top < wallProbePx ? 1 - (bounds.maxY - logoRect.top) / wallProbePx : 0);

  let bx = ux * (1 - 0.72 * wallTrapFactor) + tx * (1.05 * wallTrapFactor) + inwardWallX * 0.55;
  let by = uy * (1 - 0.72 * wallTrapFactor) + ty * (1.05 * wallTrapFactor) + inwardWallY * 0.55;
  const bLen = Math.hypot(bx, by);
  if (bLen < 1e-4) {
    const oLen = Math.hypot(openX, openY) || 1;
    bx = openX / oLen;
    by = openY / oLen;
    return { x: bx, y: by };
  }
  return { x: bx / bLen, y: by / bLen };
}

/**
 * Positionne automatiquement l'infobulle suiveuse autour du logo (bas, haut, droite, gauche)
 * en choisissant le côté optimal près des bords de l'écran et en garantissant un maintien 100 % visible.
 */
export function computeFollowingTooltipPlacement(params: {
  logoRect: RectLike;
  tooltipWidth: number;
  tooltipHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  gapPx?: number;
  edgeMarginPx?: number;
}): FollowingTooltipPlacementResult {
  const vw = Math.max(120, Number(params.viewportWidth) || 390);
  const vh = Math.max(120, Number(params.viewportHeight) || 844);
  const gap = Math.max(4, Number(params.gapPx) || 8);
  const edge = Math.max(6, Number(params.edgeMarginPx) || 8);
  const tipW = Math.min(Math.max(40, Number(params.tooltipWidth) || 220), Math.max(40, vw - edge * 2));
  const tipH = Math.min(Math.max(20, Number(params.tooltipHeight) || 34), Math.max(20, vh - edge * 2));

  const lx = params.logoRect.left;
  const ly = params.logoRect.top;
  const lw = Math.max(12, params.logoRect.width);
  const lh = Math.max(12, params.logoRect.height);
  const centerX = lx + lw * 0.5;
  const centerY = ly + lh * 0.5;

  const clampX = (val: number) => Math.round(Math.min(Math.max(val, edge), Math.max(edge, vw - tipW - edge)));
  const clampY = (val: number) => Math.round(Math.min(Math.max(val, edge), Math.max(edge, vh - tipH - edge)));

  const spaceBottom = vh - edge - (ly + lh + gap);
  const spaceTop = ly - gap - edge;
  const spaceRight = vw - edge - (lx + lw + gap);
  const spaceLeft = lx - gap - edge;

  const fitsBottom = spaceBottom >= tipH;
  const fitsTop = spaceTop >= tipH;
  const fitsRight = spaceRight >= tipW;
  const fitsLeft = spaceLeft >= tipW;

  const nearLeftEdge = lx <= edge + 28;
  const nearRightEdge = lx + lw >= vw - edge - 28;
  const nearTopEdge = ly <= edge + tipH + gap;
  const nearBottomEdge = ly + lh >= vh - edge - tipH - gap;

  let placement: PlayfulTooltipPlacement = 'bottom';

  if (nearLeftEdge && !nearTopEdge && !nearBottomEdge && fitsRight) {
    placement = 'right';
  } else if (nearRightEdge && !nearTopEdge && !nearBottomEdge && fitsLeft) {
    placement = 'left';
  } else if (nearBottomEdge && fitsTop) {
    placement = 'top';
  } else if (nearTopEdge && fitsBottom) {
    placement = 'bottom';
  } else if (fitsBottom) {
    placement = 'bottom';
  } else if (fitsTop) {
    placement = 'top';
  } else if (fitsRight) {
    placement = 'right';
  } else if (fitsLeft) {
    placement = 'left';
  } else {
    const bestRatio = [
      { side: 'bottom' as const, ratio: spaceBottom / Math.max(1, tipH) },
      { side: 'top' as const, ratio: spaceTop / Math.max(1, tipH) },
      { side: 'right' as const, ratio: spaceRight / Math.max(1, tipW) },
      { side: 'left' as const, ratio: spaceLeft / Math.max(1, tipW) },
    ].sort((a, b) => b.ratio - a.ratio)[0];
    placement = bestRatio.side;
  }

  if (placement === 'bottom') {
    return {
      left: clampX(centerX - tipW * 0.5),
      top: clampY(ly + lh + gap),
      placement: 'bottom',
    };
  }
  if (placement === 'top') {
    return {
      left: clampX(centerX - tipW * 0.5),
      top: clampY(ly - gap - tipH),
      placement: 'top',
    };
  }
  if (placement === 'right') {
    return {
      left: clampX(lx + lw + gap),
      top: clampY(centerY - tipH * 0.5),
      placement: 'right',
    };
  }
  return {
    left: clampX(lx - gap - tipW),
    top: clampY(centerY - tipH * 0.5),
    placement: 'left',
  };
}

/**
 * Crée un état initial d'escapade à partir de la boîte d'origine du logo et de la position du pointeur.
 */
export function createInitialEscapePhysicsState(params: {
  originRect: RectLike;
  pointer: Point2D;
  viewportWidth: number;
  viewportHeight: number;
  random?: () => number;
}): LogoEscapePhysicsState {
  const rng = params.random || Math.random;
  const dir = computeSmartEvasionVector({
    logoRect: params.originRect,
    pointer: params.pointer,
    viewportWidth: params.viewportWidth,
    viewportHeight: params.viewportHeight,
  });
  const initialSpeed = 148;
  const angle = Math.atan2(dir.y, dir.x);
  const turnTarget = (rng() * 2 - 1) * 0.85;
  return {
    mode: 'escaping',
    x: params.originRect.left,
    y: params.originRect.top,
    vx: dir.x * initialSpeed,
    vy: dir.y * initialSpeed,
    wanderAngle: angle,
    wanderTurnRate: turnTarget * 0.35,
    wanderTurnTarget: turnTarget,
    wanderTimerSec: 1.4 + rng() * 1.8,
    logoWidth: Math.max(16, params.originRect.width || 30),
    logoHeight: Math.max(16, params.originRect.height || 30),
  };
}

/**
 * Avance d'un pas temporel `dt` la trajectoire fluide du logo (promenade aléatoire,
 * esquive du curseur/doigt, rebond souple dans les marges du viewport, ou retour fluide à l'origine).
 */
export function stepLogoEscapePhysics(
  state: LogoEscapePhysicsState,
  params: StepLogoEscapePhysicsParams
): LogoEscapePhysicsState {
  if (state.mode === 'idle') {
    return { ...state, x: params.originX, y: params.originY, vx: 0, vy: 0 };
  }

  const dt = Math.min(0.05, Math.max(0.001, Number(params.dt) || 0.016));
  const rng = params.random || Math.random;
  const marginPx = params.viewportMarginPx ?? LOGO_VIEWPORT_MARGIN_PX;
  const evadeRadius = Math.max(36, params.evadeRadiusPx ?? ACTIVE_EVADE_RADIUS_PX);
  const retriggerRadius = Math.max(10, params.retriggerProximityPx ?? RETURN_RETRIGGER_PROXIMITY_PX);

  const bounds = computeLogoViewportBounds(
    params.viewportWidth,
    params.viewportHeight,
    state.logoWidth,
    state.logoHeight,
    marginPx
  );

  let mode: PlayfulLogoMode = state.mode;
  let x = state.x;
  let y = state.y;
  let vx = state.vx;
  let vy = state.vy;
  let wanderAngle = state.wanderAngle;
  let wanderTurnRate = state.wanderTurnRate;
  let wanderTurnTarget = state.wanderTurnTarget;
  let wanderTimerSec = state.wanderTimerSec;

  const currentRect: RectLike = {
    left: x,
    top: y,
    width: state.logoWidth,
    height: state.logoHeight,
  };

  // Si un pointeur/doigt revient frôler le logo pendant son retour à l'origine, reprendre l'esquive
  if (mode === 'returning' && params.pointer) {
    const distOnReturn = computeDistancePointToRect(params.pointer.x, params.pointer.y, currentRect);
    if (distOnReturn <= retriggerRadius) {
      mode = 'escaping';
    }
  }

  if (mode === 'returning') {
    const dx = params.originX - x;
    const dy = params.originY - y;
    const dist = Math.hypot(dx, dy);
    if (dist <= ORIGIN_ARRIVAL_EPSILON_PX) {
      return {
        ...state,
        mode: 'idle',
        x: params.originX,
        y: params.originY,
        vx: 0,
        vy: 0,
      };
    }

    const ux = dx / dist;
    const uy = dy / dist;
    const desiredSpeed = Math.min(RETURN_MAX_SPEED_PX_S, Math.max(28, dist * 1.45));
    const targetVx = ux * desiredSpeed;
    const targetVy = uy * desiredSpeed;
    const blend = 1 - Math.exp(-7.5 * dt);
    vx += (targetVx - vx) * blend;
    vy += (targetVy - vy) * blend;

    let nextX = x + vx * dt;
    let nextY = y + vy * dt;

    // Éviter tout dépassement autour de la cible finale
    const nextDist = Math.hypot(params.originX - nextX, params.originY - nextY);
    if (dist <= 6 && (nextDist >= dist || Math.hypot(vx * dt, vy * dt) >= dist)) {
      return {
        ...state,
        mode: 'idle',
        x: params.originX,
        y: params.originY,
        vx: 0,
        vy: 0,
      };
    }

    // Garder dans l'enveloppe visible élargie incluant l'origine exacte
    const retMinX = Math.min(bounds.minX, params.originX);
    const retMaxX = Math.max(bounds.maxX, params.originX);
    const retMinY = Math.min(bounds.minY, params.originY);
    const retMaxY = Math.max(bounds.maxY, params.originY);
    nextX = Math.min(Math.max(nextX, retMinX), retMaxX);
    nextY = Math.min(Math.max(nextY, retMinY), retMaxY);

    wanderAngle = Math.atan2(vy, vx);
    return {
      ...state,
      mode: 'returning',
      x: nextX,
      y: nextY,
      vx,
      vy,
      wanderAngle,
    };
  }

  // Mode 'escaping' : évolution progressive et aléatoire du cap sur tout l'écran
  wanderTimerSec -= dt;
  if (wanderTimerSec <= 0) {
    wanderTimerSec = 1.4 + rng() * 2.2;
    wanderTurnTarget = (rng() * 2 - 1) * 0.9;
  }
  const turnBlend = 1 - Math.exp(-2.6 * dt);
  wanderTurnRate += (wanderTurnTarget - wanderTurnRate) * turnBlend;
  wanderAngle += wanderTurnRate * dt;

  // Répulsion douce des bords visibles pour encourager de belles courbes sur tout l'écran
  const softWallZone = 52;
  let softWallPushX = 0;
  let softWallPushY = 0;
  if (x - bounds.minX < softWallZone) {
    softWallPushX += (1 - (x - bounds.minX) / softWallZone) * 72;
  }
  if (bounds.maxX - x < softWallZone) {
    softWallPushX -= (1 - (bounds.maxX - x) / softWallZone) * 72;
  }
  if (y - bounds.minY < softWallZone) {
    softWallPushY += (1 - (y - bounds.minY) / softWallZone) * 72;
  }
  if (bounds.maxY - y < softWallZone) {
    softWallPushY -= (1 - (bounds.maxY - y) / softWallZone) * 72;
  }

  let targetVx = Math.cos(wanderAngle) * BASE_CRUISE_SPEED_PX_S + softWallPushX;
  let targetVy = Math.sin(wanderAngle) * BASE_CRUISE_SPEED_PX_S + softWallPushY;
  let steerRate = 3.4;

  // Esquive prioritaire dès que le curseur ou le doigt s'approche
  if (params.pointer) {
    const distToRect = computeDistancePointToRect(params.pointer.x, params.pointer.y, currentRect);
    if (distToRect < evadeRadius) {
      const closeness = Math.min(1, Math.max(0, 1 - distToRect / evadeRadius));
      const evadeDir = computeSmartEvasionVector({
        logoRect: currentRect,
        pointer: params.pointer,
        viewportWidth: params.viewportWidth,
        viewportHeight: params.viewportHeight,
        marginPx,
      });
      const evadeSpeed =
        BASE_CRUISE_SPEED_PX_S +
        (MAX_EVADE_SPEED_PX_S - BASE_CRUISE_SPEED_PX_S) * Math.pow(closeness, 1.35);

      const evadeWeight = Math.min(1, 0.35 + closeness * 0.85);
      targetVx = targetVx * (1 - evadeWeight) + evadeDir.x * evadeSpeed * evadeWeight;
      targetVy = targetVy * (1 - evadeWeight) + evadeDir.y * evadeSpeed * evadeWeight;
      steerRate = 5.5 + closeness * 12;

      // Dégagement immédiat doux si un mouvement brusque du pointeur frôle de trop près le logo
      if (distToRect < MIN_POINTER_CLEARANCE_PX) {
        const pushStep = (MIN_POINTER_CLEARANCE_PX - distToRect) * 0.85;
        const nudged = clampLogoToViewport(
          { x: x + evadeDir.x * pushStep, y: y + evadeDir.y * pushStep },
          bounds
        );
        x = nudged.x;
        y = nudged.y;
      }
    }
  }

  const velBlend = 1 - Math.exp(-steerRate * dt);
  vx += (targetVx - vx) * velBlend;
  vy += (targetVy - vy) * velBlend;

  // Garantie d'une vitesse minimale douce et continue (jamais figé sur place)
  const speed = Math.hypot(vx, vy);
  const minContinuousSpeed = BASE_CRUISE_SPEED_PX_S * 0.55;
  if (speed < minContinuousSpeed) {
    const fallbackAngle = speed > 1e-3 ? Math.atan2(vy, vx) : wanderAngle;
    vx = Math.cos(fallbackAngle) * minContinuousSpeed;
    vy = Math.sin(fallbackAngle) * minContinuousSpeed;
  }

  let nextX = x + vx * dt;
  let nextY = y + vy * dt;

  // Rebond souple à l'intérieur des marges visibles du viewport
  if (nextX <= bounds.minX) {
    nextX = bounds.minX;
    if (vx < 0) vx = Math.abs(vx) * 0.86;
    wanderAngle = Math.atan2(vy, Math.max(12, vx));
  } else if (nextX >= bounds.maxX) {
    nextX = bounds.maxX;
    if (vx > 0) vx = -Math.abs(vx) * 0.86;
    wanderAngle = Math.atan2(vy, Math.min(-12, vx));
  } else if (Math.hypot(vx, vy) > 8) {
    wanderAngle = Math.atan2(vy, vx);
  }

  if (nextY <= bounds.minY) {
    nextY = bounds.minY;
    if (vy < 0) vy = Math.abs(vy) * 0.86;
    wanderAngle = Math.atan2(Math.max(12, vy), vx);
  } else if (nextY >= bounds.maxY) {
    nextY = bounds.maxY;
    if (vy > 0) vy = -Math.abs(vy) * 0.86;
    wanderAngle = Math.atan2(Math.min(-12, vy), vx);
  }

  return {
    ...state,
    mode: 'escaping',
    x: nextX,
    y: nextY,
    vx,
    vy,
    wanderAngle,
    wanderTurnRate,
    wanderTurnTarget,
    wanderTimerSec,
  };
}

/* ============================================================================
   CONTRÔLEUR DOM & REQUESTANIMATIONFRAME DÉCOUPLÉ (NAVIGATEUR UNIQUEMENT)
   ============================================================================ */

export interface PlayfulLogoControllerDebugSnapshot {
  mode: PlayfulLogoMode;
  x: number;
  y: number;
  originX: number;
  originY: number;
  tooltipVisible: boolean;
  tooltipText: string;
  tooltipPlacement: string;
  hasGhostPlaceholder: boolean;
}

export interface PlayfulLogoControllerHandle {
  resetImmediate: () => void;
  getSnapshot: () => PlayfulLogoControllerDebugSnapshot;
  destroy: () => void;
}

let activeController: PlayfulLogoControllerHandle | null = null;

function resolveCurrentAppVersionFromDOM(): string {
  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="app-build-revision"]');
    const rawContent = meta?.getAttribute('content')?.trim() || '';
    if (rawContent) {
      return rawContent.replace(/^v/i, '').replace(/-[a-z0-9._-]+$/i, '') || APP_VERSION;
    }
  }
  return APP_VERSION;
}

function ensurePlayfulTooltipElement(): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  let el = document.getElementById('brand-logo-playful-tooltip');
  if (!el) {
    el = document.createElement('div');
    el.id = 'brand-logo-playful-tooltip';
    el.className = 'brand-logo-playful-tooltip';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  return el;
}

export function initPlayfulLogoEscape(): PlayfulLogoControllerHandle | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  if (activeController) {
    return activeController;
  }

  const getLogoEl = (): HTMLElement | null => {
    const el = document.getElementById('brand-logo');
    if (!el) return null;
    if (el.dataset.menuItemId !== 'hdr-logo') return null;
    if (!el.closest('header.app-header, #app-main-header')) return null;
    return el;
  };

  let physicsState: LogoEscapePhysicsState = {
    mode: 'idle',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    wanderAngle: 0,
    wanderTurnRate: 0,
    wanderTurnTarget: 0,
    wanderTimerSec: 1.5,
    logoWidth: 30,
    logoHeight: 30,
  };

  let ghostEl: HTMLElement | null = null;
  let rafId: number | null = null;
  let lastFrameMs = 0;
  let activePointer: ActivePointerInput | null = null;
  let directLogoPressActive = false;
  let touchEligibleForEscape = false;
  let lastTouchTimestamp = 0;
  let lastPointerSampleAtMs = 0;
  let messageVariantCounter = 0;
  let cachedTooltipWidth = 240;
  let cachedTooltipHeight = 36;

  const isLowPowerActiveInDom = (): boolean =>
    Boolean(document.documentElement?.dataset?.lowPower === '1');

  const isEscapeSuppressed = (logoEl: HTMLElement): boolean => {
    const body = document.body;
    const hasOpenModalWhenIdle =
      physicsState.mode === 'idle' &&
      document.querySelector('.modal-backdrop.is-open, .modal-backdrop.active') !== null;
    return shouldSuppressEscapeForHeaderState({
      isDndDragging: Boolean(body?.classList.contains('is-dnd-dragging')),
      isHeaderDndActive: Boolean(body?.classList.contains('is-header-dnd-active')),
      isLogoMenuDragging: logoEl.classList.contains('is-menu-dragging'),
      isLogoDraggableAttr: logoEl.getAttribute('draggable') === 'true',
      directLogoPressActive,
      hasOpenModalWhenIdle,
      isLowPowerMode: isLowPowerActiveInDom(),
      isDocumentHidden: Boolean(document.hidden),
      mode: physicsState.mode,
    });
  };

  const hidePlayfulTooltip = () => {
    const tipEl = document.getElementById('brand-logo-playful-tooltip');
    if (!tipEl) return;
    tipEl.classList.remove('is-visible');
    tipEl.setAttribute('aria-hidden', 'true');
    tipEl.style.setProperty('transform', 'translate3d(-9999px, -9999px, 0)', 'important');
  };

  const syncPlayfulTooltipPosition = () => {
    const tipEl = ensurePlayfulTooltipElement();
    if (!tipEl || physicsState.mode === 'idle') return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const w = tipEl.offsetWidth || cachedTooltipWidth || 220;
    const h = tipEl.offsetHeight || cachedTooltipHeight || 34;
    cachedTooltipWidth = w;
    cachedTooltipHeight = h;

    const pos = computeFollowingTooltipPlacement({
      logoRect: {
        left: physicsState.x,
        top: physicsState.y,
        width: physicsState.logoWidth,
        height: physicsState.logoHeight,
      },
      tooltipWidth: w,
      tooltipHeight: h,
      viewportWidth: vw,
      viewportHeight: vh,
      gapPx: 8,
      edgeMarginPx: 8,
    });
    tipEl.dataset.placement = pos.placement;
    tipEl.style.setProperty('transform', `translate3d(${pos.left}px, ${pos.top}px, 0)`, 'important');
  };

  const showPlayfulTooltipForEscapade = () => {
    const tipEl = ensurePlayfulTooltipElement();
    if (!tipEl) return;
    const currentVersion = resolveCurrentAppVersionFromDOM();
    tipEl.textContent = formatPlayfulLogoTooltipText(APP_NAME, currentVersion, messageVariantCounter++);
    tipEl.classList.add('is-visible');
    tipEl.setAttribute('aria-hidden', 'false');
    cachedTooltipWidth = tipEl.offsetWidth || 230;
    cachedTooltipHeight = tipEl.offsetHeight || 34;
    syncPlayfulTooltipPosition();
  };

  const cleanupFloatingDomToOrigin = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = 0;
    const logoEl = getLogoEl();
    if (logoEl) {
      logoEl.classList.remove('is-playful-escaping');
      logoEl.style.removeProperty('transform');
      logoEl.style.removeProperty('width');
      logoEl.style.removeProperty('height');
    }
    if (ghostEl) {
      ghostEl.remove();
      ghostEl = null;
    }
    document.querySelectorAll('.brand-logo-escape-ghost').forEach((node) => node.remove());
    hidePlayfulTooltip();
    physicsState = {
      ...physicsState,
      mode: 'idle',
      vx: 0,
      vy: 0,
    };
  };

  const ensureGhostPlaceholderSynced = (logoEl: HTMLElement, width: number, height: number): HTMLElement => {
    if (!ghostEl) {
      ghostEl = document.createElement('div');
      ghostEl.id = 'brand-logo-escape-ghost';
      ghostEl.className = 'brand-logo-escape-ghost';
      ghostEl.setAttribute('aria-hidden', 'true');
    }
    ghostEl.style.width = `${width}px`;
    ghostEl.style.height = `${height}px`;
    ghostEl.style.minWidth = `${width}px`;
    ghostEl.style.maxWidth = `${width}px`;
    ghostEl.style.minHeight = `${height}px`;
    ghostEl.style.maxHeight = `${height}px`;
    ghostEl.style.flex = `0 0 ${width}px`;
    if (logoEl.parentElement && (ghostEl.parentElement !== logoEl.parentElement || ghostEl.nextElementSibling !== logoEl)) {
      logoEl.parentElement.insertBefore(ghostEl, logoEl);
    }
    return ghostEl;
  };

  const readOriginCoordinates = (logoEl: HTMLElement): RectLike => {
    if (ghostEl && ghostEl.isConnected) {
      const gr = ghostEl.getBoundingClientRect();
      if (gr.width > 0 && gr.height > 0) {
        return { left: gr.left, top: gr.top, width: gr.width, height: gr.height };
      }
    }
    const lr = logoEl.getBoundingClientRect();
    return {
      left: lr.left,
      top: lr.top,
      width: Math.max(16, lr.width || 30),
      height: Math.max(16, lr.height || 30),
    };
  };

  const onAnimationFrame = (nowMs: number) => {
    rafId = null;
    if (document.hidden || isLowPowerActiveInDom()) {
      cleanupFloatingDomToOrigin();
      return;
    }
    const logoEl = getLogoEl();
    if (!logoEl) {
      cleanupFloatingDomToOrigin();
      return;
    }

    // Si une réorganisation d'en-tête démarre, restaurer immédiatement le logo à sa place
    if (
      document.body.classList.contains('is-dnd-dragging') ||
      document.body.classList.contains('is-header-dnd-active') ||
      logoEl.classList.contains('is-menu-dragging')
    ) {
      cleanupFloatingDomToOrigin();
      return;
    }

    // Si une modale vient de s'ouvrir pendant la fuite, amorcer le retour calme vers l'origine
    if (
      physicsState.mode === 'escaping' &&
      document.querySelector('.modal-backdrop.is-open, .modal-backdrop.active') !== null
    ) {
      activePointer = null;
      physicsState = { ...physicsState, mode: 'returning' };
    }

    const dt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = nowMs;

    ensureGhostPlaceholderSynced(logoEl, physicsState.logoWidth, physicsState.logoHeight);
    const originRect = readOriginCoordinates(logoEl);
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;

    physicsState = stepLogoEscapePhysics(
      {
        ...physicsState,
        logoWidth: originRect.width,
        logoHeight: originRect.height,
      },
      {
        dt,
        viewportWidth: vw,
        viewportHeight: vh,
        originX: originRect.left,
        originY: originRect.top,
        pointer: activePointer,
      }
    );

    if (physicsState.mode === 'idle') {
      cleanupFloatingDomToOrigin();
      return;
    }

    logoEl.style.width = `${physicsState.logoWidth}px`;
    logoEl.style.height = `${physicsState.logoHeight}px`;
    logoEl.style.setProperty(
      'transform',
      `translate3d(${physicsState.x.toFixed(2)}px, ${physicsState.y.toFixed(2)}px, 0)`,
      'important'
    );
    syncPlayfulTooltipPosition();

    rafId = window.requestAnimationFrame(onAnimationFrame);
  };

  const ensureAnimationLoopRunning = () => {
    if (rafId === null) {
      lastFrameMs = 0;
      rafId = window.requestAnimationFrame(onAnimationFrame);
    }
  };

  const beginEscapeFromIdle = (logoEl: HTMLElement, pointer: ActivePointerInput) => {
    const rect = logoEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;

    ensureGhostPlaceholderSynced(logoEl, rect.width, rect.height);
    if (document.activeElement === logoEl && typeof logoEl.blur === 'function') {
      try {
        logoEl.blur();
      } catch {
        // Ignore blur errors in restricted environments
      }
    }

    physicsState = createInitialEscapePhysicsState({
      originRect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
      pointer,
      viewportWidth: vw,
      viewportHeight: vh,
    });

    logoEl.classList.add('is-playful-escaping');
    logoEl.style.width = `${rect.width}px`;
    logoEl.style.height = `${rect.height}px`;
    logoEl.style.setProperty(
      'transform',
      `translate3d(${physicsState.x.toFixed(2)}px, ${physicsState.y.toFixed(2)}px, 0)`,
      'important'
    );

    showPlayfulTooltipForEscapade();
    ensureAnimationLoopRunning();
  };

  const handleApproachCoordinate = (px: number, py: number, kind: 'mouse' | 'touch') => {
    const logoEl = getLogoEl();
    if (!logoEl) return;
    if (isEscapeSuppressed(logoEl)) return;

    const proximityThreshold =
      kind === 'touch' ? TOUCH_TRIGGER_PROXIMITY_PX : MOUSE_TRIGGER_PROXIMITY_PX;

    if (physicsState.mode === 'idle') {
      const logoRect = logoEl.getBoundingClientRect();
      if (logoRect.width <= 0 || logoRect.height <= 0) return;
      if (isPointerWithinLogoProximity(px, py, logoRect, proximityThreshold)) {
        activePointer = { x: px, y: py, kind };
        beginEscapeFromIdle(logoEl, activePointer);
      }
      return;
    }

    if (physicsState.mode === 'returning') {
      const liveRect: RectLike = {
        left: physicsState.x,
        top: physicsState.y,
        width: physicsState.logoWidth,
        height: physicsState.logoHeight,
      };
      const retriggerPx = Math.max(proximityThreshold, RETURN_RETRIGGER_PROXIMITY_PX);
      if (isPointerWithinLogoProximity(px, py, liveRect, retriggerPx)) {
        activePointer = { x: px, y: py, kind };
        physicsState = { ...physicsState, mode: 'escaping' };
        ensureAnimationLoopRunning();
      }
      return;
    }

    if (physicsState.mode === 'escaping') {
      activePointer = { x: px, y: py, kind };
      ensureAnimationLoopRunning();
    }
  };

  const triggerSmoothReturnHome = () => {
    activePointer = null;
    if (physicsState.mode === 'escaping') {
      physicsState = { ...physicsState, mode: 'returning' };
      ensureAnimationLoopRunning();
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    const now = Date.now();
    if (now - lastTouchTimestamp < 650) return;
    if (physicsState.mode === 'idle' && e.buttons !== 0) return;
    if (now - lastPointerSampleAtMs < 15 && physicsState.mode !== 'idle') {
      activePointer = { x: e.clientX, y: e.clientY, kind: 'mouse' };
      return;
    }
    lastPointerSampleAtMs = now;
    handleApproachCoordinate(e.clientX, e.clientY, 'mouse');
  };

  const onPointerDownCapture = (e: PointerEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target && target.closest('#brand-logo')) {
      directLogoPressActive = true;
      touchEligibleForEscape = false;
    }
  };

  const releaseDirectPress = () => {
    directLogoPressActive = false;
  };

  const onTouchStartCapture = (e: TouchEvent) => {
    lastTouchTimestamp = Date.now();
    let startedOnLogo = false;
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      const target = t.target instanceof Element ? t.target : null;
      if (target && target.closest('#brand-logo')) {
        startedOnLogo = true;
        break;
      }
    }
    if (startedOnLogo) {
      directLogoPressActive = true;
      touchEligibleForEscape = false;
      return;
    }
    const logoEl = getLogoEl();
    touchEligibleForEscape = Boolean(logoEl && !isEscapeSuppressed(logoEl));
  };

  const onTouchMove = (e: TouchEvent) => {
    const now = Date.now();
    lastTouchTimestamp = now;
    if (!touchEligibleForEscape || directLogoPressActive) return;
    if (!e.touches || e.touches.length === 0) return;
    const primary = e.touches[0];
    if (now - lastPointerSampleAtMs < 15) {
      if (physicsState.mode !== 'idle') {
        activePointer = { x: primary.clientX, y: primary.clientY, kind: 'touch' };
      }
      return;
    }
    lastPointerSampleAtMs = now;
    const logoEl = getLogoEl();
    if (!logoEl || isEscapeSuppressed(logoEl)) {
      touchEligibleForEscape = false;
      return;
    }
    handleApproachCoordinate(primary.clientX, primary.clientY, 'touch');
  };

  const onTouchEndOrCancel = (e: TouchEvent) => {
    lastTouchTimestamp = Date.now();
    if (!e.touches || e.touches.length === 0) {
      directLogoPressActive = false;
      touchEligibleForEscape = false;
      triggerSmoothReturnHome();
    }
  };

  const onDocumentMouseLeave = () => {
    triggerSmoothReturnHome();
  };

  const onWindowMouseOut = (e: MouseEvent) => {
    const related = e.relatedTarget as Node | null;
    if (!related) {
      triggerSmoothReturnHome();
    }
  };

  const onWindowBlur = () => {
    directLogoPressActive = false;
    touchEligibleForEscape = false;
    triggerSmoothReturnHome();
  };

  const stopImmediatelyForSleep = () => {
    directLogoPressActive = false;
    touchEligibleForEscape = false;
    activePointer = null;
    cleanupFloatingDomToOrigin();
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      stopImmediatelyForSleep();
    }
  };

  const onWindowResize = () => {
    if (physicsState.mode === 'idle') return;
    const logoEl = getLogoEl();
    if (!logoEl) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const bounds = computeLogoViewportBounds(
      vw,
      vh,
      physicsState.logoWidth,
      physicsState.logoHeight
    );
    const clamped = clampLogoToViewport({ x: physicsState.x, y: physicsState.y }, bounds);
    physicsState = { ...physicsState, x: clamped.x, y: clamped.y };
    logoEl.style.setProperty(
      'transform',
      `translate3d(${physicsState.x.toFixed(2)}px, ${physicsState.y.toFixed(2)}px, 0)`,
      'important'
    );
    syncPlayfulTooltipPosition();
  };

  window.addEventListener('mousemove', onMouseMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDownCapture, { capture: true, passive: true });
  window.addEventListener('pointerup', releaseDirectPress, { passive: true });
  window.addEventListener('pointercancel', releaseDirectPress, { passive: true });
  window.addEventListener('dragend', releaseDirectPress, { passive: true });
  window.addEventListener('touchstart', onTouchStartCapture, { capture: true, passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: true });
  window.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
  window.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
  document.addEventListener('mouseleave', onDocumentMouseLeave, { passive: true });
  document.documentElement.addEventListener('mouseleave', onDocumentMouseLeave, { passive: true });
  window.addEventListener('mouseout', onWindowMouseOut, { passive: true });
  window.addEventListener('blur', onWindowBlur, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('freeze', stopImmediatelyForSleep);
  window.addEventListener('pagehide', stopImmediatelyForSleep);
  window.addEventListener('resize', onWindowResize, { passive: true });

  const handle: PlayfulLogoControllerHandle = {
    resetImmediate: cleanupFloatingDomToOrigin,
    getSnapshot: () => {
      const logoEl = getLogoEl();
      const origin = logoEl
        ? readOriginCoordinates(logoEl)
        : { left: 0, top: 0, width: 30, height: 30 };
      const tipEl = document.getElementById('brand-logo-playful-tooltip');
      return {
        mode: physicsState.mode,
        x: physicsState.mode === 'idle' ? origin.left : physicsState.x,
        y: physicsState.mode === 'idle' ? origin.top : physicsState.y,
        originX: origin.left,
        originY: origin.top,
        tooltipVisible: Boolean(tipEl?.classList.contains('is-visible')),
        tooltipText: tipEl?.textContent || '',
        tooltipPlacement: tipEl?.dataset.placement || '',
        hasGhostPlaceholder: Boolean(ghostEl && ghostEl.isConnected),
      };
    },
    destroy: () => {
      cleanupFloatingDomToOrigin();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointerdown', onPointerDownCapture, true);
      window.removeEventListener('pointerup', releaseDirectPress);
      window.removeEventListener('pointercancel', releaseDirectPress);
      window.removeEventListener('dragend', releaseDirectPress);
      window.removeEventListener('touchstart', onTouchStartCapture, true);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEndOrCancel);
      window.removeEventListener('touchcancel', onTouchEndOrCancel);
      document.removeEventListener('mouseleave', onDocumentMouseLeave);
      document.documentElement.removeEventListener('mouseleave', onDocumentMouseLeave);
      window.removeEventListener('mouseout', onWindowMouseOut);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('freeze', stopImmediatelyForSleep);
      window.removeEventListener('pagehide', stopImmediatelyForSleep);
      window.removeEventListener('resize', onWindowResize);
      if (activeController === handle) {
        activeController = null;
      }
    },
  };

  activeController = handle;
  return handle;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const boot = () => {
    const ctrl = initPlayfulLogoEscape();
    (window as unknown as Record<string, unknown>).PlayfulLogoEscape = {
      initPlayfulLogoEscape,
      formatPlayfulLogoTooltipText,
      computeDistancePointToRect,
      isPointerWithinLogoProximity,
      shouldSuppressEscapeForHeaderState,
      computeLogoViewportBounds,
      clampLogoToViewport,
      computeSmartEvasionVector,
      computeFollowingTooltipPlacement,
      createInitialEscapePhysicsState,
      stepLogoEscapePhysics,
      controller: ctrl,
    };
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
