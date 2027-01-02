import type { RecordSurfaceEvent } from "@repo/features/analytics";
import type { ActPortClient } from "@repo/host/contract";
import type { InboxRowsSource } from "@repo/host/inbox-rows";
import type { KeptNowRead } from "@repo/host/kept-now";
import {
  type EntityReadPort,
  EntityReadProvider,
  entityReadsOver,
  HostDataProvider,
} from "@repo/host/react";
import type { PullRequestLists } from "@repo/host/task-list-following";
import { useHeldWhileHidden } from "@repo/ui-native";
import type { QueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import Constants from "expo-constants";
import { useNavigation } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import {
  createContext,
  type ReactNode,
  startTransition,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { AppState } from "react-native";
import { attachmentTelemetry } from "../attachment-reports.js";
import { crashReportsErrorReporting, reportHostFailure } from "../crash-reports.js";
import { failureCounts } from "../failure-reports.js";
import { watchJourneys } from "../journey-reports.js";
import {
  hearLaunchPhases,
  LAUNCH_PHASE,
  launchPhaseMs,
  noteHostStarting,
  noteHostStood,
  noteLaunchPhase,
} from "../launch-phases.js";
import { HostFailedScreen } from "../screens/host-failed.js";
import { releaseSplashAfterFrame } from "../splash.js";
import { onAppActiveChanged } from "./app-active.js";
import {
  deviceSeams,
  followNetworkContext,
  followPowerContext,
  hostStateRoot,
  onNetworkChanged,
} from "./device-seams.js";
import { failedHostStart } from "./host-start-failure.js";
import { InboxRowsContext } from "./inbox-rows-context.js";
import {
  launchBusyAccount,
  launchBusyAccountOrigin,
  launchFixtureProfile,
  launchFixtureScenario,
  launchStubsAuthServer,
} from "./launch-arguments.js";
import {
  type HostFollow,
  type MobileHostStartOptions,
  type StandingMobileHost,
  startMobileHost,
} from "./mobile-runtime.js";
import { appQueryClient, followOnline } from "./query-lifecycle.js";
import { type StubAnswer, standStubAuthServer, stubAuthSession } from "./stub-auth-server.js";
import { appState, followAppStateInto } from "./use-app-state.js";
import { warmIntl } from "./warm-intl.js";

export {
  useHostActs,
  useTaskListGroupsRead,
  useTaskListRow,
  useTaskListRowsOf,
} from "@repo/host/react";

const UNVERSIONED = "0.0.0";

export const APP_VERSION = Constants.expoConfig?.version ?? UNVERSIONED;

export type HostCount = RecordSurfaceEvent;

type Standing =
  | {
      readonly client: QueryClient;
      readonly pullRequests: PullRequestLists;
      readonly entities: EntityReadPort;
      readonly acts: ActPortClient;
      readonly follow: HostFollow;
      readonly count: HostCount;
      readonly inboxRows: InboxRowsSource;
      readonly keptNow: KeptNowRead;
      readonly begin: () => void;
    }
  | { readonly failed: true };

const HostCounts = createContext<HostCount | undefined>(undefined);

export function useHostCount(): HostCount {
  const count = useContext(HostCounts);

  if (count === undefined) throw new Error("A screen counted outside the host's provider.");

  return count;
}

const PullRequestContext = createContext<PullRequestLists | undefined>(undefined);

export function usePullRequestLists(): PullRequestLists {
  const lists = useContext(PullRequestContext);

  if (lists === undefined) throw new Error("Pull requests are read outside the host's provider.");

  return lists;
}

const LAUNCH_SETTLED_IDLE_MS = 2000;

function launchDrawn(): boolean {
  return (
    launchPhaseMs(LAUNCH_PHASE.INBOX) !== undefined &&
    launchPhaseMs(LAUNCH_PHASE.GATE_OPEN) !== undefined
  );
}

const LAUNCH_SETTLED = { settled: false, waiting: false, hearers: new Set<() => void>() };

function settleWhenDrawn(): void {
  if (LAUNCH_SETTLED.settled || LAUNCH_SETTLED.waiting || !launchDrawn()) return;
  LAUNCH_SETTLED.waiting = true;

  requestIdleCallback(
    () => {
      LAUNCH_SETTLED.settled = true;

      for (const heard of LAUNCH_SETTLED.hearers) heard();
      warmIntl();
    },
    { timeout: LAUNCH_SETTLED_IDLE_MS },
  );
}

function hearLaunchSettled(heard: () => void): () => void {
  LAUNCH_SETTLED.hearers.add(heard);
  const stopPhases = hearLaunchPhases(settleWhenDrawn);
  settleWhenDrawn();

  return () => {
    LAUNCH_SETTLED.hearers.delete(heard);
    stopPhases();
  };
}

export function useLaunchSettled(): boolean {
  return useSyncExternalStore(hearLaunchSettled, () => LAUNCH_SETTLED.settled);
}

export function useWholeListRead(): boolean {
  const navigation = useNavigation();
  const [begun, begin] = useState(() => navigation.isFocused() || LAUNCH_SETTLED.settled);
  const settled = useDeferredValue(useLaunchSettled());

  useFocusEffect(
    useCallback(() => {
      startTransition(() => begin(true));
    }, []),
  );

  useEffect(() => {
    if (settled) begin(true);
  }, [settled]);

  return begun || settled;
}

async function busyAccountStub(): Promise<StubAnswer | undefined> {
  if (!launchBusyAccount()) return undefined;
  const { busyAccountAnswer, busyAccountAt } = await import("../dev/busy-account-server.js");
  const origin = launchBusyAccountOrigin();

  return origin === undefined ? busyAccountAnswer : busyAccountAt(origin);
}

async function launchOptions(): Promise<MobileHostStartOptions> {
  const device = deviceSeams();

  const base = {
    errorReporting: crashReportsErrorReporting,
    watchActs: (link) => watchJourneys(attachmentTelemetry.watchUploads(link)),
    fixture: launchFixtureProfile(),
    fixtureScenario: launchFixtureScenario(),
    appVersion: APP_VERSION,
    stateRoot: hostStateRoot(),
  } satisfies Omit<MobileHostStartOptions, "device">;

  if (!launchStubsAuthServer()) return { ...base, device };
  standStubAuthServer(await busyAccountStub());

  return {
    ...base,
    device: {
      ...device,
      authSession: stubAuthSession,
      openSocket: () => Effect.succeed({ unreachable: true }),
    },
  };
}

async function startHost(): Promise<StandingMobileHost> {
  return startMobileHost(await launchOptions());
}

export function HostProvider({ children }: { readonly children: ReactNode }) {
  useEffect(() => followOnline(onNetworkChanged), []);
  useEffect(followNetworkContext, []);
  useEffect(followPowerContext, []);
  const [standing, setStanding] = useState<Standing | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [startCounts] = useState(failureCounts.hostStarts);
  useEffect(() => {
    let live = true;
    let started: StandingMobileHost | undefined;
    let stopFollowing: (() => void) | undefined;
    let stopWaiting: (() => void) | undefined;
    setStanding(undefined);
    noteHostStarting();

    const failed = (said: string, cause: unknown) => {
      console.error(said, cause);
      stopWaiting?.();
      stopWaiting = failedHostStart({
        front: AppState.currentState !== "background",
        onAppActiveChanged,
        shown: () => {
          reportHostFailure(cause);

          if (!live) return;
          startCounts.failed();
          setStanding({ failed: true });
        },
        retried: () => {
          if (live) setAttempt((count) => count + 1);
        },
      });
    };

    startHost()
      .then((host) => {
        if (!live) {
          void host.close();

          return;
        }

        started = host;
        noteLaunchPhase(LAUNCH_PHASE.STARTED);

        host.opened.then(
          () => {
            if (live) startCounts.opened();
          },
          (cause: unknown) => {
            if (live) failed("The account's concerns could not open.", cause);
          },
        );

        const client = appQueryClient();
        const following = followAppStateInto(host.state, client);
        stopFollowing = following.stop;

        noteHostStood();
        setStanding({
          client,
          pullRequests: following.pullRequests,
          entities: entityReadsOver(following.entities, host.listedIds),
          acts: host.acts,
          follow: host.follow,
          count: host.count,
          inboxRows: host.inboxRows,
          keptNow: host.keptNow,
          begin: host.begin,
        });
      })
      .catch((cause: unknown) => failed("The app's host could not start.", cause));

    return () => {
      live = false;
      stopWaiting?.();
      stopFollowing?.();
      void started?.close();
    };
  }, [attempt, startCounts]);
  useEffect(() => {
    if (standing === undefined) return undefined;

    if (!("failed" in standing)) standing.begin();

    return releaseSplashAfterFrame();
  }, [standing]);

  if (standing === undefined) return null;

  if ("failed" in standing) {
    return (
      <HostFailedScreen
        onRetry={() => {
          startCounts.retried();
          setAttempt((count) => count + 1);
        }}
      />
    );
  }

  return (
    <HostDataProvider
      client={standing.client}
      acts={standing.acts}
      follows={standing.follow}
      appState={appState}
      keptNow={standing.keptNow}
      useHiddenHold={useHeldWhileHidden}
      onFocusChanged={onAppActiveChanged}
    >
      <HostCounts.Provider value={standing.count}>
        <InboxRowsContext.Provider value={standing.inboxRows}>
          <PullRequestContext.Provider value={standing.pullRequests}>
            <EntityReadProvider value={standing.entities}>{children}</EntityReadProvider>
          </PullRequestContext.Provider>
        </InboxRowsContext.Provider>
      </HostCounts.Provider>
    </HostDataProvider>
  );
}
