// packages/core/src/index.ts
//
// xanima-core PUBLIC API BARREL — the only supported surface.
//
// Hand-curated re-export of the engine's public symbols. Every name here was
// copied verbatim from the owning module's `export` declarations. Consumers
// (`packages/mcp`, `packages/openwave`) import ONLY from `xanima-core`.
//
// Modules ported in later tasks (context-assembly, awake-replay,
// proactive-monitor, extraction, episode-lanes, valor, morning, compaction,
// tools) append their exports to this file in their own task.

// ---------------------------------------------------------------------------
// types — shared shapes + DEFAULT_CONFIG (re-exported by the wildcard below)
// ---------------------------------------------------------------------------
export * from "./types.js";

// ---------------------------------------------------------------------------
// db — connection pool, meta store, maintenance
// ---------------------------------------------------------------------------
export {
  getDb, closeDb, closeAllDbs, getMeta, setMeta, maintenance,
  bumpWriteCounter, getWriteCount, getFtsOptimizeEvery,
  resolveBusyTimeoutMs, DEFAULT_BUSY_TIMEOUT_MS,
} from "./db.js";
export type { GetDbOptions } from "./db.js";

// ---------------------------------------------------------------------------
// nodes — node CRUD, FTS, FSRS retrievability, salience, ps-hash, dopamine
// ---------------------------------------------------------------------------
export {
  writeNode, getNode, touchNode, ftsSearchNodes, getNeighbors, getTopByType,
  getOperationalProcedures, markNodesAccessed, reviveNode, searchDormantNodes,
  getActiveGoals, getReviewQueue, propagateDopamineSpike, decayEligibilityTraces,
  decayRetrievability, fsrsRetrievability, getRetrievability, computeSalience,
  computePsHash, psHashHamming, updatePsHash,
} from "./nodes.js";

// ---------------------------------------------------------------------------
// edges — bitemporal edge CRUD, inhibition
// ---------------------------------------------------------------------------
export {
  writeEdge, closeEdge, closeEdgesFromNode, closeEdgesToNode,
  getActiveEdgesFrom, getInhibitedNodeIds, edgeExists, edgeExistsEitherDirection, getEdge,
} from "./edges.js";

// ---------------------------------------------------------------------------
// embeddings — queue, fetch/cache, vector search, auto-link, RRF fusion
// ---------------------------------------------------------------------------
export {
  queueEmbedding, drainEmbeddingQueue, sweepMissingEmbeddings, fillMissingEmbeddings, clearEmbeddingQueues,
  fetchEmbedding, fetchEmbeddingCached, storeEmbedding, upsertNodeVector, rebuildNodesVec, vectorSearchNodes,
  autoLinkNode, rrfFuse, cosineSimilarity, bufferToFloat32,
  embeddingCacheStats, clearEmbeddingCache, EXPECTED_VEC_DIM,
} from "./embeddings.js";
export type { EmbeddingCacheStats } from "./embeddings.js";

// ---------------------------------------------------------------------------
// retrieval — hybrid recall + bootstrap
// ---------------------------------------------------------------------------
export { hybridRetrieve, bootstrapRetrieve } from "./retrieval.js";

// ---------------------------------------------------------------------------
// episodes — episode log, session summaries, importance scoring
// ---------------------------------------------------------------------------
export {
  appendEpisode, getEpisodesSince, getEpisodeCount, getEpisodesByIds,
  getRecentEpisodes, searchEpisodes, incrementEpisodeRipple, scoreImportance,
  getSessionSummaries, getTurnsAround, getEpisodesNear, formatSourceTurns,
} from "./episodes.js";

// ---------------------------------------------------------------------------
// consolidation — subconscious tick, REM/SWS consolidation, neuromodulators
// ---------------------------------------------------------------------------
export {
  setSubagentRunner, getNeuromodulatorState, shouldConsolidate,
  subconsciousTick, runConsolidation, forgetNodeById,
} from "./consolidation.js";
export type {
  SubagentRunInput, SubagentRunResult, SubagentRunner,
} from "./consolidation.js";

// ---------------------------------------------------------------------------
// activation — spreading activation + working memory
// ---------------------------------------------------------------------------
export {
  spreadActivation, workingMemoryBoost, updateWorkingMemory,
  clearWorkingMemory, clearStaleWorkingMemory,
} from "./activation.js";

// ---------------------------------------------------------------------------
// self-model — identity / goals / user-model store
// ---------------------------------------------------------------------------
export {
  getSelfModel, updateSelfModelField, formatSelfModelForContext,
} from "./self-model.js";

// ---------------------------------------------------------------------------
// entity-resolution — near-duplicate detection, coreference merge
// ---------------------------------------------------------------------------
export {
  jaccardShingles, findNearDuplicates, deduplicateExisting, mergeCoreferentNodes,
} from "./entity-resolution.js";
export type { DuplicateCandidate } from "./entity-resolution.js";

// ---------------------------------------------------------------------------
// skill-evolution — skill candidate detection + generation
// ---------------------------------------------------------------------------
export { detectSkillCandidates, generateSkill } from "./skill-evolution.js";

// ---------------------------------------------------------------------------
// reset — full brain wipe
// ---------------------------------------------------------------------------
export { resetBrain } from "./reset.js";
// procedures — learning that became a step-by-step skill
export { runProcedurePass, getProcedure, listProcedures, procedureCounts, formatProcedure, PROCEDURE_SOURCE } from "./procedures.js";
export type { ProcedureRow, ProcedureView, ProcedurePassResult } from "./procedures.js";
export type { ResetResult } from "./reset.js";

// ---------------------------------------------------------------------------
// db-backup — snapshot / restore / prune
// ---------------------------------------------------------------------------
export {
  getBackupDir, createBackup, restoreBackup, listBackups, getBackupInfo,
  deleteBackup, getLatestBackup, getBackupStorageUsage,
} from "./db-backup.js";

// ---------------------------------------------------------------------------
// metrics — snapshot + Prometheus / text formatters
// ---------------------------------------------------------------------------
export {
  collectMetrics, formatPrometheusMetrics, formatMetricsAsText,
} from "./metrics.js";
export type { MetricsSnapshot } from "./metrics.js";

// ---------------------------------------------------------------------------
// observability — counters, event log
// ---------------------------------------------------------------------------
export {
  bumpCounter, getCounters, setLastConsolidationAt, getLastConsolidationAt,
  isObservabilityEnabled, logObservabilityEvent,
} from "./observability.js";

// ---------------------------------------------------------------------------
// resilience — retry / timeout / fallback / circuit-breaker / health
// ---------------------------------------------------------------------------
export {
  retryWithBackoff, withTimeout, withFallback, executeAll,
  safeErrorToString, assertExists, healthCheck,
  TimeoutError, CircuitBreaker, CircuitBreakerOpenError, Result, RateLimiter,
} from "./resilience.js";
export type { RetryOptions } from "./resilience.js";

// ---------------------------------------------------------------------------
// wal-retry — SQLITE_BUSY retry wrappers
// ---------------------------------------------------------------------------
export { executeWithWalRetry, executeWithWalRetrySync } from "./wal-retry.js";
export type { WalRetryOptions } from "./wal-retry.js";

// ---------------------------------------------------------------------------
// validation — brain_* tool argument validators
// ---------------------------------------------------------------------------
export {
  validateBrainQuery, validateBrainWrite, validateBrainLink, validateBrainSupersede,
  validateBrainHistory, validateBrainExpand, validateBrainReview, validateBrainForget,
  validateBrainEdges, formatValidationErrors,
} from "./validation.js";
export type {
  ValidationError, ValidationResult,
  BrainQueryArgs, BrainWriteArgs, BrainLinkArgs, BrainSupersedArgs,
  BrainHistoryArgs, BrainExpandArgs, BrainReviewArgs, BrainForgetArgs, BrainEdgesArgs,
} from "./validation.js";

// ---------------------------------------------------------------------------
// update-check — npm version check
// ---------------------------------------------------------------------------
export { updateCheckDisabled, isNewer, checkForUpdate } from "./update-check.js";

// ---------------------------------------------------------------------------
// utils — agent-id resolution, sentence classification, bounded collections
// ---------------------------------------------------------------------------
export {
  agentIdFromKey, classifySentence, importanceForType, jaccardSim,
  extractBalancedJson, BoundedTtlMap, BoundedTtlSet,
} from "./utils.js";

// ---------------------------------------------------------------------------
// llm — shared OpenRouter chat-completion call (consolidation REM + extraction)
// ---------------------------------------------------------------------------
export { callOpenRouter } from "./llm.js";

// ---------------------------------------------------------------------------
// extraction — LLM-based durable-fact extraction from queued episodes. Keeps a
// module-level per-agent pending-episode queue driven by openwave hooks + the
// scheduler. Degrades to a keyword heuristic when no OpenRouter key is present.
// Ported from clawbrain-v4/src/extraction.ts.
// ---------------------------------------------------------------------------
export {
  queueEpisodeForExtraction, drainExtractionQueue, guardProceduralFacts,
} from "./extraction.js";
export type {
  ExtractedFact, TemporalRelation, DrainResult,
} from "./extraction.js";

// ---------------------------------------------------------------------------
// episode-lanes — foreground/background episode-lane classification
// ---------------------------------------------------------------------------
export { classifyEpisodeLane, isForegroundLane } from "./episode-lanes.js";
export type { EpisodeLane } from "./episode-lanes.js";

// ---------------------------------------------------------------------------
// morning — wake-up brief (fires when the gap since last session > 4h)
// ---------------------------------------------------------------------------
export { getMorningBrief, formatMorningBlock } from "./morning.js";
export type { MorningBrief } from "./morning.js";

// ---------------------------------------------------------------------------
// valor — Value-Of-Recall utility gating. Module-level pending-injection map
// is driven by openwave hooks (recordInjection on prompt build,
// scoreReplyAgainstInjections on llm_output). Reads/writes nodes.inject_count
// and nodes.inject_hits (schema v17).
// ---------------------------------------------------------------------------
export {
  isNodeUsed, valorFactor, recordInjection, scoreReplyAgainstInjections,
  clearPendingInjections,
} from "./valor.js";

// ---------------------------------------------------------------------------
// context-assembly — the "wake up knowing" text-block builders openwave injects
// on every agent turn (self-model header, bootstrap, query-gated recall,
// always-on procedural rules). Ported from clawbrain-v4/src/bootstrap.ts.
// ---------------------------------------------------------------------------
export {
  getDreamContext, buildSelfModelHeader, buildBootstrapContext,
  buildRecallContext, buildProceduralContext, BRAIN_HEADER,
} from "./context-assembly.js";
export type { Surface } from "./context-assembly.js";

// ---------------------------------------------------------------------------
// 0.7 current task: the task frame (what this session is working on), the
// "[BRAIN: now]" block, this-session recent turns, owner-phrase task signals
// (focus / handoff) and the low-information-prompt test.
// ---------------------------------------------------------------------------
export {
  setTaskFrame, getTaskFrame, clearTaskFrame, touchTaskFrame, latestTaskFrame, listTaskFrames, expireTaskFrames,
  clearFramesForPlan, clearFramesForGoal, isLowInformationPrompt, currentTaskEnabled, taskFrameTtlMs, DEFAULT_SESSION_KEY,
} from "./task-frame.js";
export type { TaskFrame, TaskFrameInput, TaskFrameSetBy } from "./task-frame.js";
export { buildNowContext, buildSessionRecentContext, recentHandoffs } from "./now-context.js";
export type { Handoff, NowContextOptions } from "./now-context.js";
export { detectTaskSignals, applyTaskSignals } from "./task-signals.js";
export type { TaskSignals, AppliedTaskSignals, ApplyTaskSignalsOptions } from "./task-signals.js";

// ---------------------------------------------------------------------------
// proactive-monitor — CogniFold pre-recall priming. Runs at the top of every
// before_prompt_build pass and bumps eligibility_trace on nodes matching the
// last few episodes (FTS), the current neuromodulator state, and the semantic
// neighbourhood of the last user message. Ported from clawbrain-v4.
// ---------------------------------------------------------------------------
export { runProactiveMonitor } from "./proactive-monitor.js";

// ---------------------------------------------------------------------------
// awake-replay — awake SWR-analog tick (30-min cadence): stabilises high-ripple
// nodes, forms Hebbian associate edges from co-activation, prospective replay of
// goal neighbours, and a dream-context snapshot. Ported from clawbrain-v4.
// ---------------------------------------------------------------------------
export { awakeReplayTick, recordCoactivations } from "./awake-replay.js";

// ---------------------------------------------------------------------------
// compaction — after_compaction handler: mines the compaction summary for
// durable nodes (classified + FTS-deduped) and wires sequential `before` edges.
// Ported from clawbrain-v4.
// ---------------------------------------------------------------------------
export { handleCompaction } from "./compaction.js";

// ---------------------------------------------------------------------------
// tools — the unified brain_* tool surface shared by mcp + openwave
// ---------------------------------------------------------------------------
export {
  BRAIN_TOOL_DEFS, dispatchBrainTool, MCP_TOOL_NAMES, OPENWAVE_TOOL_NAMES,
} from "./tools.js";
export type {
  BrainToolDef, BrainToolInputSchema, BrainToolResult,
} from "./tools.js";

// ---------------------------------------------------------------------------
// system-noise — OpenClaw machinery-turn classifier + retire registry keys
// ---------------------------------------------------------------------------
export {
  SILENT_REPLY_TOKEN, HEARTBEAT_TOKEN, INTERNAL_WAKE_MARKERS, SYSTEM_RUN_TRIGGERS,
  isSilentReplyText, isInternalWakeText, isHeartbeatSessionKey, classifySystemTurn, isSystemNoiseTurn,
  isSystemNoiseEpisode, compileSystemTurnPatterns, NoisePairTracker, resolveSystemNoiseSettings,
  RETIRED_NODE_META_PREFIX, RETIRED_EPISODE_META_PREFIX,
} from "./system-noise.js";
export type { TurnSignals, NoiseVerdict, NoiseOptions, InputProvenanceLike, SystemNoiseSettings } from "./system-noise.js";

// ── Xanima env / data-dir compatibility (0.1.x: SHARPWAVE_* still honoured) ──
export {
  envGet, envSet, envDelete, envSnapshot, envRestore,
  resolveDataDir, defaultDataHome, deprecationWarnOnce, suppressDeprecationWarning,
  setDeprecationWarningSink, resetDeprecationWarnings,
  ENV_PREFIX, LEGACY_ENV_PREFIX, DATA_DIR_NAME, LEGACY_DATA_DIR_NAME,
} from "./env.js";

// ── Xanima 0.1.0 belief foundation ─────────────────────────────────────────
export {
  CONFIDENCE_LEVEL_SCORE, DEFAULT_CONFIDENCE_BY_SOURCE, confidenceLevel, parseConfidence,
  isConfidenceLevel, isSourceType, isSensitivity, inferSourceType,
  relativeTime, parseAsOf, beliefTag,
} from "./belief-meta.js";
export {
  DOWNSTREAM_EDGE_TYPES, relatedDownstream, formatRelated, retractNode, supersedeNode,
  queryAsOf, statusAt, verifyNode, computeBrainStatus, formatBrainStatus, statusFooter,
  runBeliefReviewPass, getSleepSummary, saveSleepSummary, countNodesEdges,
} from "./beliefs.js";
export type {
  RelatedNode, RetractResult, SupersedeOptions, SupersedeResult, SleepSummary, BrainStatus,
} from "./beliefs.js";
export { SCHEMA_VERSION, migrateV19, migrateV29, migrateV30, migrateV31, migrateV32 } from "./db.js";
// inner life (v29, mood ladder v30): functional motivation layer
export {
  NEEDS, NEED_SPECS, NEED_START, REST_START, EVENT_KINDS, TRAIT_EFFECTS, innerConfig, innerLifeEnabled, readTraits, traitMods, rewardPredictionError, moodletIntensity,
  TRAIT_SYNONYMS, MOOD_RUNGS, resolveTrait, moodRungFor, nextMoodRung,
  innerTick, innerEvent, addWant, resolveWant, innerSleep, innerSnapshot, formatInnerHeader, formatInnerStatus, innerTurnHeader,
} from "./inner-life.js";
// inner life, continuity (v31): wants that come back, away notes, mood weather, bonds
export {
  continuityConfig, addWants, touchWant, dueWant, innerAway, awayText, composeAwayItems, foldAwayNotes, durationWords,
  weatherText, weatherData, composeWeather, recentWeather, feelingPhrase,
  bondUpdate, bondRemove, listBonds, bondDirection, bondSleep, SETTLE, UNSETTLED_AT, BOND_DIRECTIONS, BOND_WARM_AT, BOND_COOL_AT,
  continuityTurn, continuitySleep, continuitySnapshot, formatContinuityStatus, MAX_WANTS_PER_IMPORT,
} from "./inner-continuity.js";
export type {
  ContinuityConfig, WantResurfaceConfig, AwayConfig, WeatherConfig, BondsConfig, ImportWantsResult, DueWant, AwayInput, AwayResult,
  WeatherData, WeatherMoodlet, BondDirection, Settle, BondView, BondInput, BondResult, ContinuitySnapshot,
} from "./inner-continuity.js";
// inner life, self-waking (v32): wants that start a turn
export {
  selfWakeConfig, withPace, selfWakeOn, claimWake, finishWake, readWakeReply, wakeLine, addWakeNote, changeWakeNote, cancelWakeNote, signalWake,
  pauseWakes, resumeWakes, wakeStatus, formatWakeStatus, dispatchWakeTool, hearMeanwhile, MAX_WAKE_NOTES, recordContact, contactOn, togetherOn, invite, answerInvite, askToBe, endBeing, answerToBe, leaveTogether, takeOut, sentOut, deliverIn, movesOf, keepMove, usedMove, dropMove, intentOf, keepIntent, habitsOf, practiseAct, practiseTool, sayVerb, readWhereabouts, see, keepSight, sightsOf, lookFor, inFront, sightBook,
} from "./inner-wake.js";
export { sameEvent, parseEvery } from "./inner-notes.js";
export { saveLeftOff, ownWords, buildLeftOff, leftOffOn } from "./inner-leftoff.js";
export type { LeftOffInput, LeftOffRead } from "./inner-leftoff.js";
export { tasted, tastesOf, tastesOn, tastesIn, noticeTastes, formatTastes } from "./inner-tastes.js";
export type { Taste, TasteInput, TasteView, Standing, Sort } from "./inner-tastes.js";
export { feel, feltMoment, MOMENTS, feelingsOf, feelingsOn, feelingsIn, noticeFeelings, formatFeelings } from "./inner-feelings.js";
export { posted, postsOf, seenOn, urgesDb, formatSeen, REASONS } from "./inner-seen.js";
export type { Reason, SeenConfig, Urge, PostView, Answer } from "./inner-seen.js";
export type { Feeling, Moment, FeelInput, FeltNow } from "./inner-feelings.js";
export { brainBasics, buildEveryday, everydayDetails, everydayOn, learn, knownTo } from "./inner-everyday.js";
export type { EverydayRead, Senses, Known } from "./inner-everyday.js";
export { promisesIn, deedsIn, noticePromises, saidPromises } from "./inner-promises.js";
export { contactConfig, CONTACT_KINDS, CONTACT_FROM } from "./inner-contact.js";
export type { ContactAlert, ContactConfig, ContactKind, ContactFrom, WaitingContact } from "./inner-contact.js";
export { checkMove, describeBody, fitMove, notDrawn, moveKey, MAX_MOVES } from "./inner-moves.js";
export type { Body, BodyPart, Move, MoveStep, MoveInput, MoveCheck } from "./inner-moves.js";
export { SIGHT_W, SIGHT_H, MAX_VIEWS } from "./inner-sight.js";
export type { View, Glimpse, Sight, SightInput, SightWhy, SeeOptions, SeenThing, Found } from "./inner-sight.js";
export { describeIntent, intentStep, readIntent, MAX_INTENT_STEPS, MAX_ACT } from "./inner-intent.js";
export type { Intent } from "./inner-intent.js";
export { asUsual, comesToMind, describeHabits, readHabits, noHabits, practise, usedTool, toolsInHand, habitKey, HABIT } from "./inner-habits.js";
export type { Habits, Practice } from "./inner-habits.js";
export { readMoveWords, moveSteps } from "./inner-move-words.js";
export type { MoveWords } from "./inner-move-words.js";
export { readVerb } from "./inner-verbs.js";
export type { Verb } from "./inner-verbs.js";
export type { WorldConfig, Whereabouts, SelfWakeConfig, ClaimOptions, WakeOrder, WakeClaim, WakeSkip, WakeKind, WakeOutcome, FinishInput, FinishResult, WakeStatus, WakeNoteInput, InviteInput, MeetIn, MeetOut, MeetResult, OpenPlan } from "./inner-wake.js";
export type { Need, InnerEventKind, InnerLifeConfig, NeedState, Moodlet, Want, InnerSnapshot, InnerEventInput, WantInput, MoodRung, TraitResolution } from "./inner-life.js";
export { buildStatusFooter } from "./context-assembly.js";
export { parseBeliefArgs } from "./tools.js";

// ── Xanima 0.2.0: decision ledger, goals, drift, triggers ──────────────────
export { migrateV20, migrateV21 } from "./db.js";
export {
  recordDecision, updateDecisionOutcome, queryDecisions, getDecision, formatDecision, extractDecisionCandidates,
  autoExtractDecisions, applyDecisionBoost, runDecisionPass, decisionCounts, resolveGoalCurrent, OUTCOME_STATUSES,
  confirmDecision, expireDecisionDrafts, prepareLessonVectors, lessonSimilarity,
} from "./decisions.js";
export type { DecisionView, DecisionRow, DecisionOption, OutcomeStatus, RecordDecisionInput, DecisionCandidate, DecisionPassResult } from "./decisions.js";
export {
  setGoal, updateGoal, listGoals, goalHistory, formatGoal, formatGoalHistory, runDriftPass, maybeRunDailyDrift,
  buildGoalTurnContext, goalCounts, parsePriority, deriveKeywords, currentGoalRow, GOAL_ACTIONS, GOAL_STATUSES,
  ackAlignmentNote, criteriaKeywords, isGoalTalk, ALIGNMENT_NOTE_MAX_OFFERS,
  normGoalTitle, GOAL_TITLE_MAX, looksLikeChatFragment, listLegacyGoals, pauseLegacyGoals, resumeLegacyGoals,
} from "./goals.js";
export type { GoalRow, GoalStatus, GoalAction, TriggerSpec, DriftFlag, DriftResult, GoalTurnContext, GoalHistory, LegacyGoal, LegacyPauseResult } from "./goals.js";
export { CONTINUITY_TOOL_DEFS, CONTINUITY_TOOL_NAMES, dispatchContinuityTool } from "./continuity-tools.js";
export type { ContinuityResult, ContinuityToolDef } from "./continuity-tools.js";
export { CONTINUITY_READ_ONLY_TOOLS } from "./continuity-tools.js";
// ── Xanima 0.3.0: reflection, replay, open items, commitments, plans, meta-tools ──
export { draftReflection, storeReflection, reflect, formatReflection, runReflectionPass, reflectionBody } from "./reflection.js";
export type { ReflectInput, ReflectionDraft, ReflectResult } from "./reflection.js";
export {
  createOpenItem, updateOpenItem, getOpenItem, listOpenItems, formatOpenItem, extractOpenItemCandidates, autoExtractOpenItems,
  expireOpenItemDrafts, surfaceOpenItem, openItemCounts, OPEN_KINDS, OPEN_STATUSES,
} from "./open-items.js";
export type { OpenKind, OpenStatus, OpenItemRow, OpenItemView, OpenItemCandidate } from "./open-items.js";
export {
  createCommitment, updateCommitment, getCommitment, listCommitments, formatCommitment, runCommitmentCheck, commitmentCounts,
  createPlan, updatePlan, getPlan, listPlans, formatPlan, addBlockers, removeBlockers, blockersOf, blockerDone, PLAN_STATUSES,
} from "./plans.js";
export type { CommitmentView, PlanView, PlanStatus, CommitAction, PlanAction } from "./plans.js";
export { replay, changesSince, formatChanges, conflicts, briefing, forgetImpact } from "./meta-tools.js";
export { parseWhen } from "./continuity-util.js";
export { migrateV22 } from "./db.js";
// Xanima 0.4.0 — Soul Package (portable continuity: export / import / fork / three-way merge / review)
export {
  SOUL_FORMAT, exportSoul, serializeSoul, canonicalJson, validateSoul, parseSoul, signSoul, generateSoulKeyPair,
  importSoul, mergeSoul, diffSoul, formatSoulDiff, formatImportReport, listReviews, getReview, reviewCounts, formatReview,
  acceptReview, rejectReview, writeSoulSqlite, soulSummary, looksLikeIdentityRewrite, brainFingerprint, originIdOf,
} from "./soul.js";
export type { SoulPackage, SoulContent, SoulItem, SoulGoal, SoulLesson, SoulProvenance, SoulOptions, SoulValidation, SoulDiff, ImportReport, ImportOptions, ReviewItem, ExportSoulOptions } from "./soul.js";
export { SOUL_TOOL_DEFS, SOUL_TOOL_NAMES, SOUL_AGENT_TOOLS, dispatchSoulTool, soulToolNeedsAdmin } from "./soul-tools.js";
export type { SoulToolCtx } from "./soul-tools.js";
export { migrateV23 } from "./db.js";
// Xanima 0.5.0 — rooms (context bus), controllable injection, poisoning quarantine
export { migrateV24, migrateV25 } from "./db.js";
export {
  ROOM_TOOL_DEFS, ROOM_TOOL_NAMES, ROOM_ROLES, ROOM_NAME_RE, ROOM_BRAIN_PREFIX, PUBLISHABLE_TYPES, roomBrainName, isRoomBrain, roleAtLeast,
  openRoomRegistry, ensureRoomRegistry, getRoom, createRoom, roleOf, setMember, revokeMember, listMembers, roomsFor, allRooms,
  parseRoomFilter, subscribe, unsubscribe, subscriptionsFor, filterAccepts,
  publishNodes, unpublish, withdrawAll, roomQuery, roomConflicts, formatRoomItem, formatRoomConflict,
} from "./rooms.js";
export type { RoomRole, RoomInfo, MemberRow, RoomFilter, RoomItem, PublishResult, RoomConflict, RoomToolDef } from "./rooms.js";
export {
  setFocus, readFocus, tickFocus, describeFocus, parseFocusRule, matchesRule, sensitiveRelevant, applyInjectionControls,
  injectionCategories, DEFAULT_INJECTION_CATEGORIES, FOCUS_BOOST,
} from "./injection-control.js";
export type { FocusKind, FocusRule, FocusState, FocusArgs, Injectable, ControlReport } from "./injection-control.js";
export {
  INJECTION_RE, looksLikeInjection, classifyWrite, gateWrite, gateToolCall, gateNotice, applyQuarantinedOp, quarantineCounts,
  quarantineMode, describeQuarantineOp, GOAL_TOOLS, GATED_TOOLS,
} from "./quarantine.js";
export type { QuarantineMode, QuarantineOp, QuarantineVerdict, GateResult } from "./quarantine.js";
export { FOCUS_TOOL_DEF, parseScopeTags, setScopeTags } from "./tools.js";
export type { InjectionCategories } from "./types.js";

// Xanima 0.5.0 follow-up: agent-evolved identity (versioned, revertible, guarded)
export {
  IDENTITY_TOOL_DEF, IDENTITY_TOOL_NAME, IDENTITY_STEERING_NOTE, IDENTITY_ORIGINS, DEFAULT_IDENTITY_CONFIG, identityConfig, parseIdentity, renderIdentity, identityFields,
  proposeIdentityChange, applyIdentityChange, revertIdentityVersion, identityHistory, formatIdentityHistory, formatIdentityChange,
  identityStatus, listValues, dispatchIdentityTool, recordIdentityImport, lockedFieldChange, acceptHeldIdentityChange,
} from "./identity.js";
export type { IdentityConfig, IdentityRequest, IdentityResult, IdentityChangeRow, AttestedProvenance, IdentityStatus, IdentityLine } from "./identity.js";
export type { Tie, TieResult, TieBody } from "./inner-ties.js";
export { noticeTalk, talkWords, TALK_GAP } from "./inner-talk.js";
export { readSaidTo } from "./inner-heard.js";
export type { SaidTo } from "./inner-heard.js";
export type { Talk, TalkInput } from "./inner-talk.js";
export { readSleep, readPhone } from "./inner-body.js";
export type { Sleep, Phone } from "./inner-body.js";

// Host-attested simulation receipts (v39).
export { WORLD_EVENT_KINDS, syncWorldReceipts, worldTurnContext } from "./world-bridge.js";
export type { WorldReceipt, WorldBinding, WorldEventKind } from "./world-bridge.js";
