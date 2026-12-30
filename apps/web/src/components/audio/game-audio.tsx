"use client";

import type { GamePhase, ResourceInventory, TradeOffer } from "@settersaga/game";
import { useCallback, useEffect, useRef } from "react";

import {
  installAudioUnlock,
  playSoundEffect,
  preloadSoundEffects,
  setSoundEffectsMuted,
} from "@/components/audio/sound-engine";
import {
  getGameEndSound,
  getTradeOfferSound,
  getViewerEventCues,
  type SoundEffect,
} from "@/lib/game/audio-cues";
import type { RoomEventView } from "@/lib/game/types";

const TURN_REMINDER_DELAY_MS = 25_000;

export function GameAudio({
  actionNumber,
  activePlayerId,
  events,
  isConnected,
  isPaused,
  isRequiredActor,
  phaseKind,
  soundEffectsVolume,
  tradeOffer,
  viewerPlayerId,
  viewerResources,
  winnerPlayerId,
}: {
  actionNumber: number;
  activePlayerId: string;
  events: readonly RoomEventView[];
  isConnected: boolean;
  isPaused: boolean;
  isRequiredActor: boolean;
  phaseKind: GamePhase["kind"];
  soundEffectsVolume: number;
  tradeOffer: TradeOffer | null;
  viewerPlayerId: string;
  viewerResources: Readonly<ResourceInventory>;
  winnerPlayerId: string | null;
}) {
  const lastEventId = events.at(-1)?.id;
  const lastEventIdRef = useRef(lastEventId);
  const playing = isConnected && !isPaused && phaseKind !== "finished";
  const previousActivePlayerIdRef = useRef(actionNumber === 0 ? null : activePlayerId);
  const previousPhaseRef = useRef(phaseKind);
  const previousTradeOfferRef = useRef(tradeOffer);
  const previousViewerResourcesRef = useRef(viewerResources);
  const soundEffectsVolumeRef = useRef(soundEffectsVolume);

  useEffect(() => {
    soundEffectsVolumeRef.current = soundEffectsVolume;
    setSoundEffectsMuted(soundEffectsVolume <= 0);
  }, [soundEffectsVolume]);

  const pendingCuesRef = useRef(new Set<number>());

  useEffect(() => {
    installAudioUnlock();
    preloadSoundEffects();
  }, []);

  const cuesEnabled = playing && soundEffectsVolume > 0;
  useEffect(() => {
    if (!cuesEnabled) return;
    const pendingCues = pendingCuesRef.current;
    return () => {
      for (const timeoutId of pendingCues) window.clearTimeout(timeoutId);
      pendingCues.clear();
    };
  }, [cuesEnabled]);

  const playSound = useCallback((sound: SoundEffect, delayMs = 0) => {
    if (soundEffectsVolumeRef.current <= 0) return;
    if (delayMs <= 0) {
      playSoundEffect(sound, soundEffectsVolumeRef.current);
      return;
    }
    const timeoutId = window.setTimeout(() => {
      pendingCuesRef.current.delete(timeoutId);
      playSoundEffect(sound, soundEffectsVolumeRef.current);
    }, delayMs);
    pendingCuesRef.current.add(timeoutId);
  }, []);

  useEffect(() => {
    const previousViewerResources = previousViewerResourcesRef.current;
    previousViewerResourcesRef.current = viewerResources;
    const newestEvent = events.at(-1);
    if (!newestEvent || newestEvent.id === lastEventIdRef.current) {
      return;
    }

    lastEventIdRef.current = newestEvent.id;
    if (!playing) {
      return;
    }

    const cues = getViewerEventCues(
      newestEvent,
      phaseKind,
      viewerPlayerId,
      previousTradeOfferRef.current,
      previousViewerResources,
      viewerResources,
    );
    for (const cue of cues) {
      playSound(cue.sound, cue.delayMs);
    }
  }, [events, phaseKind, playSound, playing, viewerPlayerId, viewerResources]);

  useEffect(() => {
    const previousTradeOffer = previousTradeOfferRef.current;
    previousTradeOfferRef.current = tradeOffer;
    const sound = getTradeOfferSound(previousTradeOffer, tradeOffer, viewerPlayerId);
    if (playing && sound) {
      playSound(sound);
    }
  }, [playSound, playing, tradeOffer, viewerPlayerId]);

  useEffect(() => {
    const previousPhase = previousPhaseRef.current;
    previousPhaseRef.current = phaseKind;
    if (previousPhase !== "finished" && phaseKind === "finished") {
      playSound(getGameEndSound(winnerPlayerId, viewerPlayerId));
    }
  }, [phaseKind, playSound, viewerPlayerId, winnerPlayerId]);

  useEffect(() => {
    const previousActivePlayerId = previousActivePlayerIdRef.current;
    previousActivePlayerIdRef.current = activePlayerId;
    if (playing && previousActivePlayerId !== activePlayerId) {
      playSound(activePlayerId === viewerPlayerId ? "turn" : "nextTurn");
    }
  }, [activePlayerId, playSound, playing, viewerPlayerId]);

  useEffect(() => {
    if (activePlayerId !== viewerPlayerId || !isRequiredActor || !playing) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      playSound("turn");
    }, TURN_REMINDER_DELAY_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [activePlayerId, isRequiredActor, lastEventId, phaseKind, playSound, playing, viewerPlayerId]);

  return null;
}
