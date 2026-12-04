import type { GlobalAction } from "../engine/actions";
import { Game } from "../engine/game";
import { Analysis } from "./analysis";
import { copyLink, openRecordAt, syncAddress } from "./address";
import { liveAnnouncer } from "./announce";
import { botLabel, botOf, modelName, setMainModel, setModelLabel, withModel } from "./bots";
import { closePopoverOnEscapeOrOutside, element, onPress, openWhereItFits } from "./dom";
import { AutoControls } from "./autoControls";
import { type Controls, controlStates } from "./controlRules";
import { type AutoHost, AutoPlay } from "./autoplay";
import { GamesCard } from "./gamesCard";
import { SeatWatch } from "./seatWatch";
import { type GameRecord, GameHistory } from "./history";
import { ModelManager, type ModelState, type StartInfo } from "../model/manager";
import type { ModelEnv } from "../model/store";
import { GameController, HUMAN, isOfferedSize, type Player, type Players, samePlayer, type SearchPort, type Side, type Speed } from "./controller";
import { type NetworkChoice, networkChoices } from "./modelInfo";
import { describeNetwork } from "./networkText";
import { keepNote, saveSetupText, saveShowEval, savedSetupText, savedShowEval, savedStorage, takeNote } from "./persistence";
import { type Change, type NetworksAt, readPreferences, savePreferences, seatFor, type Settings, settingsAfter, settingsAfterSeatEdit, shownSeats, touched } from "./settings";
import { type Strength, strengthOf } from "./seatChoice";
import { addressOf, FIRST_VISIT_PLAYERS, isOwnAddress, readSetup, seatsForLink, seatsOf, setupText } from "./setupLink";
import { cellAt, wallAt } from "./geometry";
import { WallPreview } from "./pointer";
import { drawHelp, setHelp, Tooltips } from "./tooltip";
import { SeatControls, type SeatContext } from "./seatControls";
import { fallbackSentence, SeatModels, setSeatPlayers } from "./seatModels";
import { supportsSize } from "../model/card";
import { statusIsMuted, statusText } from "./status";
import { describeTarget, findAction, moveCursor } from "./targets";
import { AboutTabs } from "./view/about";
import { drawAnalysis } from "./view/analysis";
import { BoardView } from "./view/board";
import { attachHelp, drawControls } from "./view/controls";
import { EvalView } from "./view/eval";
import { drawViewing, MovesView } from "./view/moves";
import { drawNetwork } from "./view/network";
import { drawSeats } from "./view/seats";

/** How the page gets the network: where to fetch it from, and how to give it to the search worker. */
export interface NetworkSource {
  readonly env: ModelEnv;
  readonly start: (model: ArrayBuffer, info: StartInfo) => Promise<void>;
  /** Frees the worker's session for a model that is no longer used. */
  readonly stop?: (id: string) => Promise<void>;
}

const SIDES = ["p1", "p2"] as const;
/** The seats a link that names none of them, or not well, falls back to: a person against the main network at Fast. */
const DEFAULT_PLAYERS: Players = { p1: HUMAN, p2: botOf("fast") };
const describePlayer = (player: Player): string => (player === HUMAN ? "Human" : botLabel(player));
/** The page may be about to reload once: it is not cross-origin isolated yet, and the service worker that makes it so reloads it. */
const reloadPending = (): boolean => !window.crossOriginIsolated && "serviceWorker" in navigator;

/** Wires the controller to the page: draws the position, the players and the eval bar, and turns clicks and keys into moves. */
export function startPage(port: SearchPort, network: NetworkSource): GameController {
  const board = element("board", SVGSVGElement);
  const sizeSelect = element("size", HTMLSelectElement);
  const speedGroup = element("speed", HTMLElement);
  const statusLine = element("status", HTMLElement);
  const retryButton = element("retry", HTMLButtonElement);
  const undoButton = element("undo", HTMLButtonElement);
  const toggleButton = element("toggle", HTMLButtonElement);
  const stepButton = element("step", HTMLButtonElement);
  const analysisToggle = element("analysis-toggle", HTMLInputElement);
  const networkRetry = element("network-retry", HTMLButtonElement);
  const showEval = element("show-eval", HTMLInputElement);
  const newButton = element("new", HTMLButtonElement);
  closePopoverOnEscapeOrOutside(element("network", HTMLDetailsElement), document);
  closePopoverOnEscapeOrOutside(element("view", HTMLDetailsElement), document);
  openWhereItFits(element("view", HTMLDetailsElement), element("view-pop", HTMLElement));
  const tooltips = new Tooltips(document);
  attachHelp(document);

  const preview = new WallPreview();
  let cursor: GlobalAction | null = null; // shown only once the keyboard is in use on the board
  const boardView = new BoardView(board);
  const evalView = new EvalView();
  const movesView = new MovesView();
  /** Whether the viewer has picked a seat, or opened a link that did: until then the seats are the site's default, which follows the network. */
  let seatsChosen = false;
  /** The setup the person last chose here, read at the start; null until they choose one. */
  const saved = readSetup(savedSetupText(), DEFAULT_PLAYERS);
  /**
   * Every setting the viewer chose, each changed only by its own control (`settingsAfter`) and kept between visits:
   * links, auto-play's games and fallbacks for a board change the game on the page, never these.
   */
  const seats = saved?.players ?? FIRST_VISIT_PLAYERS;
  const preferences = readPreferences(savedStorage());
  /** A network seat's kept strength is the one it plays at, so the Strength control and the seat agree from the start. */
  const strengthAt = (side: Side): Strength => {
    const seat = seats[side];
    return seat !== HUMAN && seat.engine === "network" ? strengthOf(seat) : preferences.strengths[side];
  };
  let settings: Settings = { ...preferences, showEvaluation: savedShowEval(), size: saved?.size ?? 9, seats, strengths: { p1: strengthAt("p1"), p2: strengthAt("p2") } };
  /**
   * The players of a game opened from a link or the Games card, or of auto-play's alternated game, while it is on the
   * board: the pickers show them without saving them. Null while the board holds a game of the saved seats.
   */
  let gameSeats: Players | null = null;
  /**
   * Changes one setting and keeps only what it touched, so an unrelated change never saves the first visit's seats.
   * A seat change made while the pickers show a game's own players saves what they show, then the change.
   */
  const change = (made: Change): void => {
    const adopted = gameSeats !== null && (made.kind === "seat" || made.kind === "strength" || made.kind === "swapSides");
    settings = adopted ? settingsAfterSeatEdit(settings, shownSeats(settings, gameSeats), made) : settingsAfter(settings, made);
    if (adopted) gameSeats = null;
    const keys = adopted ? [...touched(made), "seats" as const, "strengths" as const] : touched(made);
    if (keys.includes("size") || keys.includes("seats")) saveSetupText(setupText({ size: settings.size, players: settings.seats }));
    if (keys.includes("showEvaluation")) saveShowEval(settings.showEvaluation);
    if (keys.some((key) => key !== "size" && key !== "seats" && key !== "showEvaluation")) savePreferences(savedStorage(), settings);
  };
  /** While a game opened from a link or the Games card is on the board, the board size shows its size, not the setting; null otherwise. */
  let openedSize: number | null = null;
  showEval.checked = settings.showEvaluation;
  analysisToggle.checked = settings.analysis;
  speedGroup.querySelector<HTMLInputElement>(`input[value="${settings.speed}"]`)!.checked = true;
  /** The game whose end was last put in the history, so a finished game is listed once, and not one that was only opened. */
  let recordedHash = "";
  /** The game whose end was last announced, so a finished game of two bots is announced once. */
  let announcedEnd = "";
  /** The status line is not read aloud for a moment after a seat change, which announces itself; it is polite again after. */
  let quietStatus = false;
  const quietForSeatChange = (): void => {
    quietStatus = true;
    setTimeout(() => {
      quietStatus = false;
      render();
    }, 300);
  };

  const announce = liveAnnouncer(element("live", HTMLElement));

  const controller = new GameController(port, () => analysis.update());
  controller.setSpeed(settings.speed);
  let progressFrame = false;
  let announcedModel = "";
  const models = new ModelManager(network.env, network.start, () => {
    // Progress arrives with every chunk of the download; draw it at most once a frame. Other changes draw at once.
    if (announcedModel === "downloading" && models.state(controller.size).status === "downloading") {
      if (!progressFrame) {
        progressFrame = true;
        requestAnimationFrame(() => {
          progressFrame = false;
          networkChanged();
        });
      }
      return;
    }
    networkChanged();
  }, network.stop);
  const modelState = (): ModelState => models.state(controller.size);
  /** Gallery models the seats of the game on the board search with. */
  const seatModelIds = (): string[] => SIDES.flatMap((side) => {
    const seat = controller.players[side];
    return seat !== HUMAN && seat.model !== undefined ? [seat.model] : [];
  });
  /** The seats' own models whose download failed: the top bar's Retry download tries them again with the main network. */
  const failedSeatModels = (): string[] => seatModelIds().filter((id) => models.stateFor(id, controller.size).status === "failed");
  /** A model state whose message names models by name, never by id (the loader and the worker name them by id). */
  const plain = (state: ModelState): ModelState => {
    if (!("message" in state) || state.message === undefined) return state;
    const message = models.published.reduce((text, id) => text.replaceAll(id, modelName(id)), state.message);
    return { ...state, message } as ModelState;
  };
  const modelStatusSaid = (id: string, state: ModelState): void => {
    const title = modelName(id);
    const shown = plain(state);
    const why = shown.status === "failed" || shown.status === "unavailable" ? (shown.message ?? "") : "";
    announce(state.status === "ready" ? `${title} is ready.` : `${title} could not be loaded. ${why}`.trim());
  };
  const seatModels = new SeatModels(models, modelStatusSaid);
  /** Every published model's card is read once: its name labels the seat pickers, summaries and blurbs, and it fills its tab in "About the bots". */
  const cardsAsked = new Set<string>();
  const cardsFailed = new Set<string>();
  const about = new AboutTabs(network.env, (id) => {
    cardsAsked.delete(id);
    cardsFailed.delete(id);
    askForCards();
  });
  const askForCards = (): void => {
    for (const id of models.published) {
      if (cardsAsked.has(id)) continue;
      cardsAsked.add(id);
      models.card(id).then(
        (card) => {
          setModelLabel(id, card.displayName);
          reconcileModels();
          render();
        },
        () => {
          cardsFailed.add(id);
          render();
        },
      );
    }
  };
  /** Whether a seat may keep a model other than the main one on a board of `size`: one that is published and plays that size (a card not read yet cannot say no). */
  const offered = (id: string, size: number): boolean => {
    if (models.publishesAny === null) return true;
    const card = models.cardIfLoaded(id);
    return models.published.includes(id) && id !== models.mainIdFor(size) && (card === null || supportsSize(card, size));
  };
  /** The network entries of the seat pickers for the board on the page. */
  const networksNow = (): NetworkChoice[] =>
    networkChoices({ mainId: models.mainIdFor(controller.size), published: models.published, card: (id) => models.cardIfLoaded(id), size: controller.size, cardFailed: (id) => cardsFailed.has(id) });
  /** A sentence for the viewer (a seat that lost its network, a link that could not be read, a board size waiting for New game), shown in the status line while the game it was said for is on the board. */
  let notice: { readonly text: string; readonly hash: string } | null = null;
  /** False once the model index is read and publishes no network at any size; true while that is not known yet. */
  const networkPublished = (): boolean => models.publishesAny !== false;
  /** Which game controls can be used now, and whether the evaluation is shown. */
  const controlsNow = (): Controls =>
    controlStates({
      players: controller.players,
      networkPublished: networkPublished(),
      showEvaluation: showEval.checked,
      gameOver: controller.result !== null,
      running: controller.running,
      started: controller.moves.length > 0,
      canStep: controller.canStep,
      canUndo: controller.canUndo,
      failed: controller.error !== null,
      autoEnabled: autoplay.enabled,
      countdown: autoplay.countdown !== null,
    });
  const evalVisible = (): boolean => controlsNow().evalBar;
  const analysisOpen = (): boolean => networkPublished() && analysisToggle.checked;
  // Readings cost searches: they are made only for the eval bar or the Analysis list, when one of them is showing.
  const analysis = new Analysis(controller, port, () => modelState().status === "ready", render, () => evalVisible() || analysisOpen());

  const gameLog = new GameHistory(savedStorage());
  const seatWatch = new SeatWatch();
  const games = new GamesCard(gameLog, announce, () => statusLine.focus(), () => (controller.moves.length > 0 && controller.result === null) || autoplay.active, openRecord);
  const autoHost: AutoHost = {
    get size() {
      return controller.size;
    },
    get players() {
      return controller.players;
    },
    get hasHuman() {
      return controller.hasHuman;
    },
    get running() {
      return controller.running;
    },
    get result() {
      return controller.result;
    },
    get moves() {
      return controller.moves;
    },
    load(game, players) {
      preview.clear();
      analysis.reset();
      evalView.reset();
      controller.setNetworkReady(models.state(game.size).status === "ready");
      controller.load(game, players);
      gameSeats = players;
      seatWatch.begin(players);
      networkChanged();
      void models.select(controller.size);
    },
    start: () => controller.start(),
  };
  const autoplay = new AutoPlay(autoHost, Math.random, () => render());
  autoplay.enabled = settings.autoPlay;
  autoplay.swapSides = settings.alternateSides;
  autoplay.variedOpenings = settings.variedOpenings;
  const autoControls = new AutoControls(autoplay);

  /** Opens a game from the Games card as its link would: both players as they were, at its end, with nothing playing. */
  function openRecord(record: GameRecord): void {
    const wasAuto = autoplay.active;
    const navigation = { hash: location.hash, push: (hash: string) => window.history.pushState(null, "", hash) };
    if (openRecordAt(record, navigation, openHash)) announce(`${wasAuto ? "Auto-play stopped. " : ""}Game ${record.id} is on the board as it ended, with its players.`);
  }

  /** A person may move: it is a person's turn, and the position on the board is the latest. */
  const canPlay = (): boolean => controller.humanToMove && !analysis.viewingPast;

  /** Where networks play on a board of `size`, for `seatFor`. */
  const networksAt = (size: number): NetworksAt => ({ any: models.state(size).status !== "unavailable", offered });
  /** Who plays each seat on a board of `size`: the seats as chosen, with a network that cannot play there replaced (the choice is kept). */
  const playedSeats = (size: number): Players => ({ p1: seatFor(settings.seats.p1, size, networksAt(size)), p2: seatFor(settings.seats.p2, size, networksAt(size)) });
  const seatContext = (side: Side) => (): SeatContext => ({
    chosen: shownSeats(settings, gameSeats).seats[side],
    strength: shownSeats(settings, gameSeats).strengths[side],
    networks: networksNow(),
    played: (player) => seatFor(player, controller.size, networksAt(controller.size)),
  });
  /** A seat the viewer changed reaches the settings and the game at once; the board size alone waits for New game. */
  const seatChanged = (side: Side, made: Change): void => {
    seatsChosen = true;
    const hadHuman = controller.hasHuman;
    // The sentence below says it; the status line stays quiet for this change, so a toggle is read once.
    quietForSeatChange();
    change(made);
    setSeatPlayers(controller, { ...controller.players, [side]: playedSeats(controller.size)[side] }, syncSeatModels);
    render();
    const seat = settings.seats[side];
    const announcement = `Player ${side === "p1" ? 1 : 2}: ${seat === HUMAN ? "Human" : botLabel(seat)}.`;
    if (hadHuman !== controller.hasHuman) announce(controller.hasHuman ? announcement : "Both players are bots: press Start to watch.");
    else announce(announcement);
  };
  const seatControls = (side: Side): SeatControls =>
    new SeatControls(side, seatContext(side), (seat) => seatChanged(side, { kind: "seat", side, seat }), (strength) => seatChanged(side, { kind: "strength", side, strength }));
  const controls = { p1: seatControls("p1"), p2: seatControls("p2") };
  const chosenPlayers = (): Players => settings.seats;

  /** After the network changed: the bots that wait for it may move, and a seat whose network cannot play the board is played by one that can. */
  function networkChanged(): void {
    const state = modelState();
    if (state.status !== announcedModel) {
      announcedModel = state.status;
      if (state.status === "downloading") announce("Downloading the network.");
      else if (state.status === "ready" || state.status === "failed") announce(describeNetwork(plain(state), controller.size).line);
    }
    controller.setNetworkReady(state.status === "ready");
    askForCards();
    // With no network published the default seats play Normal from the start; nothing was lost, so nothing is said.
    reconcileModels(!seatsChosen && state.status === "unavailable" && state.reason === "none-published");
    syncSeatModels();
    analysis.update();
  }

  /**
   * Brings the game's players in line with the seats as chosen (`seatFor`): a seat whose network cannot play the
   * board (its card was read after it was picked, or the network is not offered here) is played by the board's main
   * network or by Normal, said in the status line and aloud unless `silent`. The seat keeps its choice for a board it plays.
   */
  function reconcileModels(silent = false): void {
    const before = controller.players;
    const networks = networksAt(controller.size);
    const players = { p1: seatFor(before.p1, controller.size, networks), p2: seatFor(before.p2, controller.size, networks) };
    if (samePlayer(players.p1, before.p1) && samePlayer(players.p2, before.p2)) return;
    setSeatPlayers(controller, players, syncSeatModels);
    if (!silent) tell(fallbackSentence(before, players, controller.size, modelName, models.mainIdFor(controller.size)));
  }

  /** Says that a seat's network does not play the board, in the status line until the game changes, and aloud. */
  /** Says `sentence` in the status line until the game changes, and aloud. */
  function tell(sentence: string | null): void {
    if (sentence === null) return;
    notice = { text: sentence, hash: controller.hash };
    announce(sentence);
    render();
  }

  /** Loads the gallery models the seats hold and frees those no seat holds; tells the controller which are ready. */
  function syncSeatModels(): void {
    seatModels.sync(seatModelIds(), (id) => models.stateFor(id, controller.size));
    controller.setReadyModels(new Set(seatModelIds().filter((id) => models.stateFor(id, controller.size).status === "ready")));
  }

  const networkShort = (id: string | null): string => describeNetwork(plain(id === null ? modelState() : models.stateFor(id, controller.size)), controller.size).short;

  function render(): void {
    setMainModel(models.mainIdFor(controller.size));
    const canMove = canPlay();
    const state = boardView.draw(controller, analysis, canMove, preview.wall, cursor);
    drawViewing(controller, analysis);
    const waitingModel = controller.waitingModel;
    const text = statusText(controller, networkShort(waitingModel), waitingModel === null ? undefined : modelName(waitingModel));
    // A seat that lost its network says so first, until the game changes.
    if (notice !== null && notice.hash !== controller.hash) notice = null;
    const shown = notice === null ? text : `${notice.text} ${text}`;
    if (statusLine.textContent !== shown) statusLine.textContent = shown;
    setHelp(statusLine, shown);
    // Two bots playing on change the line with every move; keep it quiet, also after the end, and say the end of the game once through #live.
    statusLine.setAttribute("aria-live", statusIsMuted(controller) || quietStatus ? "off" : "polite");
    const result = controller.result;
    seatWatch.observe(controller.players, controller.moves.length);
    if (result === null) {
      recordedHash = "";
      announcedEnd = "";
    } else if (recordedHash !== controller.hash) {
      recordedHash = controller.hash;
      // The record names the network that played, so the game keeps its name if another model later plays this size.
      const mainId = models.mainIdFor(controller.size);
      const named = (seat: Player): Player => (seat !== HUMAN && seat.engine === "network" && seat.model === undefined && mainId !== null ? withModel(seat, mainId) : seat);
      const finished = seatWatch.finished({ size: controller.size, players: controller.players, result, moves: controller.moves });
      gameLog.add({ ...finished, p1: named(finished.p1), p2: named(finished.p2) });
    }
    autoplay.update();
    // The end of a game and the countdown that follows it are one sentence, read once.
    const sentences: string[] = [];
    if (!controller.hasHuman && result !== null && announcedEnd !== controller.hash) {
      announcedEnd = controller.hash;
      sentences.push(text);
    }
    const countdown = autoplay.takeAnnouncement();
    if (countdown !== null) sentences.push(countdown);
    if (sentences.length > 0) announce(sentences.join(" "));
    drawSeats(state, controller, analysis.viewingPast, controls, networkShort);
    // The board size shows an opened game's own size until another game starts; its blurb says so.
    const opened = openedSize !== null && openedSize !== settings.size ? `Showing the opened game's board; your setting is ${settings.size} × ${settings.size}.` : "";
    drawHelp(sizeSelect.closest("label")!, "", opened);
    drawControls(controlsNow(), controller);
    games.draw();
    autoControls.draw();
    movesView.draw(controller, analysis);
    evalView.draw(controller, analysis, evalVisible(), tooltips);
    drawAnalysis(controller, analysis, analysisOpen(), announce);
    const seatNetworks = [...new Set(seatModelIds())].filter((id) => id !== models.mainIdFor(controller.size)).map((id) => ({ name: modelName(id), state: plain(models.stateFor(id, controller.size)) }));
    const mainId = models.mainIdFor(controller.size);
    drawNetwork(plain(modelState()), controller.size, seatNetworks, mainId === null ? "Network" : modelName(mainId));
    about.sync(models.published, (id) => models.cardIfLoaded(id), (id) => cardsFailed.has(id));
    syncAddress(addressOf(controller.hash, controller.players, models.mainIdFor(controller.size)));
  }

  /** The cell or groove under the pointer. */
  function targetAt(event: PointerEvent): GlobalAction | null {
    const point = board.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const { x, y } = point.matrixTransform(board.getScreenCTM()!.inverse());
    const cell = cellAt(x, y, controller.size);
    if (cell) return { kind: "move", ...cell };
    const slot = wallAt(x, y, controller.size);
    return slot ? { kind: "wall", ...slot } : null;
  }

  function play(target: GlobalAction): void {
    const action = findAction(controller.state, target);
    if (action === null) {
      announce(`${describeTarget(controller.state, target)}.`);
      return;
    }
    preview.clear();
    controller.playHuman(action);
  }

  board.addEventListener("pointerdown", () => {
    if (cursor !== null) {
      cursor = null;
      render();
    }
  });
  board.addEventListener("pointermove", (event) => {
    if (canPlay() && preview.move(event.pointerType, targetAt(event))) render();
  });
  board.addEventListener("pointerleave", (event) => {
    if (preview.leave(event.pointerType)) render();
  });
  board.addEventListener("pointerup", (event) => {
    const target = targetAt(event);
    if (!canPlay()) return;
    const release = preview.release(event.pointerType, target);
    if (release === "play") play(target!);
    else if (release === "preview") {
      render();
      announce(`${describeTarget(controller.state, target!)}. Tap again to place it.`);
    } else render();
  });

  /** Steps through the game for a key (`back` and `forward` name the two arrows; Home and End jump to the ends); returns whether it was one. */
  function review(key: string, back: string, forward: string): boolean {
    if (key === back) analysis.step(-1);
    else if (key === forward) analysis.step(1);
    else if (key === "Home") analysis.goTo(0);
    else if (key === "End") analysis.goTo(controller.moves.length);
    else return false;
    return true;
  }

  /** Puts the keyboard cursor on the pawn of the side to move the first time the keyboard is used. */
  function startCursor(): GlobalAction {
    const state = controller.state;
    const mover = controller.mover === "p1" ? 0 : 1;
    return { kind: "move", row: state.row(mover), col: state.col(mover) };
  }

  board.addEventListener("focus", () => {
    // A focus that came from a click or tap is not keyboard use; it draws no cursor.
    if (!board.matches(":focus-visible")) return;
    cursor = cursor ?? startCursor();
    render();
    announce(`${describeTarget(controller.state, cursor)}.`);
  });
  board.addEventListener("blur", () => {
    cursor = null;
    render();
  });
  board.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (review(key, "PageUp", "PageDown")) {
      event.preventDefault();
      return;
    }
    if (cursor === null) {
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "h", "v", "p", "Enter", " "].includes(key)) return;
      event.preventDefault();
      cursor = startCursor();
      render();
      announce(`${describeTarget(controller.state, cursor)}.`);
      return;
    }
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (canPlay()) play(cursor);
      else if (analysis.viewingPast) announce(`Viewing ${analysis.where}; press Back to live to play.`);
      else announce(controller.hasHuman ? "It is not your move." : "Two bots are playing; pick Human for a side to play it.");
      return;
    }
    const next = moveCursor(cursor, key, controller.size);
    if (next === null) return;
    event.preventDefault();
    cursor = next;
    render();
    announce(`${describeTarget(controller.state, next)}.`);
  });

  /** Starts a game on the chosen board size with the chosen players. */
  function newGame(): void {
    autoplay.interrupt();
    preview.clear();
    analysis.reset();
    evalView.reset();
    const size = Number(sizeSelect.value);
    // Before the game starts, so a bot that moves first does not search with another size's network.
    controller.setNetworkReady(models.state(size).status === "ready");
    // A network that does not play the new board (an fc model off its size) gives way there, said once for both seats; the seats keep their choice.
    const played = playedSeats(size);
    notice = null;
    openedSize = null;
    gameSeats = null;
    controller.newGame(size, played);
    tell(fallbackSentence(chosenPlayers(), played, size, modelName, models.mainIdFor(size)));
    networkChanged();
    void models.select(controller.size);
  }

  /** Opens the game in the address bar's hash if it is one the site offers; otherwise says so. Returns whether it did. */
  function openHash(hash = location.hash): boolean {
    try {
      const game = Game.fromHash(hash);
      // Before anything changes: a link may name a size the engine reads and the site does not offer.
      if (!isOfferedSize(game.size)) throw new RangeError(`The site has no ${game.size} × ${game.size} board`);
      const linked = seatsOf(hash);
      const seats = linked === null ? seatsForOlderLink(game) : seatsForLink(linked, DEFAULT_PLAYERS, game.moves.length);
      autoplay.interrupt();
      // A game that is already over is shown, not played, so it is not listed again.
      if (game.result !== null) recordedHash = game.toHash();
      preview.clear();
      analysis.reset();
      evalView.reset();
      controller.setNetworkReady(models.state(game.size).status === "ready");
      // A link's seats are restored as they were; two bots wait for Start, as they always do.
      controller.load(game, seats);
      gameSeats = seats;
      seatWatch.begin(seats);
      // The pickers keep the settings; the board size shows the opened game's until another game starts, and says so.
      sizeSelect.value = String(controller.size);
      openedSize = controller.size;
      seatsChosen = true;
      networkChanged();
      void models.select(controller.size);
      if (linked !== null && linked.unreadable.length > 0) {
        const parts = linked.unreadable.map((side) => `Player ${side === "p1" ? 1 : 2} is ${describePlayer(DEFAULT_PLAYERS[side])}`);
        const sentence = `Part of the link could not be read, so ${parts.join(" and ")}.`;
        tell(sentence);
        // The address is put right at once; if the page is about to reload for cross-origin isolation, the sentence is said again there.
        if (reloadPending()) keepNote(sentence, Date.now());
      }
      return true;
    } catch {
      tell("That link could not be opened, so it was ignored.");
      networkChanged();
      syncAddress(addressOf(controller.hash, controller.players, models.mainIdFor(controller.size)));
      return false;
    }
  }

  /**
   * The seats for an older link, which names none: the person plays the side to move, or player 1 if the game is
   * over, against the bot chosen.
   */
  function seatsForOlderLink(game: Game): Players {
    const chosen = playedSeats(game.size);
    const bot = chosen.p1 !== HUMAN ? chosen.p1 : chosen.p2 !== HUMAN ? chosen.p2 : DEFAULT_PLAYERS.p2;
    const human: Side = game.result === null && !game.state.p1Turn ? "p2" : "p1";
    return human === "p1" ? { p1: HUMAN, p2: bot } : { p1: bot, p2: HUMAN };
  }

  newButton.addEventListener("click", () => {
    newGame();
    change({ kind: "size", size: controller.size });
  });
  sizeSelect.addEventListener("change", () => {
    openedSize = null;
    change({ kind: "size", size: Number(sizeSelect.value) });
    render();
    tell("Board size chosen. It applies when you press New game.");
  });
  element("swap", HTMLButtonElement).addEventListener("click", () => {
    seatsChosen = true;
    quietForSeatChange();
    change({ kind: "swapSides" });
    // The game on the board swaps its own two players, which are the settings' unless a link or auto-play set them.
    setSeatPlayers(controller, { p1: controller.players.p2, p2: controller.players.p1 }, syncSeatModels);
    render();
    announce("Sides swapped.");
  });
  showEval.addEventListener("change", () => {
    change({ kind: "showEvaluation", on: showEval.checked });
    analysis.update();
  });
  onPress(toggleButton, () => {
    if (!controller.running) autoplay.start();
    else {
      autoplay.pause();
      controller.pause();
    }
  });
  onPress(stepButton, () => controller.step());
  speedGroup.addEventListener("change", (event) => {
    const speed = (event.target as HTMLInputElement).value as Speed;
    controller.setSpeed(speed);
    change({ kind: "speed", speed });
  });
  onPress(undoButton, () => controller.undo());
  onPress(retryButton, () => controller.retry());
  analysisToggle.addEventListener("change", () => {
    change({ kind: "analysis", on: analysisToggle.checked });
    analysis.update();
  });
  for (const [id, kind] of [["auto-on", "autoPlay"], ["auto-swap", "alternateSides"], ["auto-opening", "variedOpenings"]] as const) {
    const box = element(id, HTMLInputElement);
    box.addEventListener("change", () => change({ kind, on: box.checked }));
  }
  onPress(element("step-live", HTMLButtonElement), () => analysis.goTo(controller.moves.length));
  // Left and Right step through the game from the move list and its buttons; Home and End jump to the ends.
  element("moves-title", HTMLElement).closest("section")!.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
    if (review(event.key, "ArrowLeft", "ArrowRight")) event.preventDefault();
  });
  onPress(element("step-first", HTMLButtonElement), () => analysis.goTo(0));
  onPress(element("step-prev", HTMLButtonElement), () => analysis.step(-1));
  onPress(element("step-next", HTMLButtonElement), () => analysis.step(1));
  onPress(element("step-last", HTMLButtonElement), () => analysis.goTo(controller.moves.length));
  onPress(networkRetry, () => {
    void models.retry(controller.size);
    for (const id of failedSeatModels()) seatModels.retry(id);
  });
  element("copy", HTMLButtonElement).addEventListener("click", () => {
    copyLink(announce, element("copy", HTMLButtonElement));
  });
  window.addEventListener("hashchange", () => {
    if (!isOwnAddress(location.hash, controller.hash, controller.players, models.mainIdFor(controller.size))) openHash();
  });

  // Without a link the page starts from the setup the person last chose here, if any, the person moving first; a link wins.
  // A sentence kept by the page before its reload for isolation; taken first, so this page keeps its own for the next one.
  const carried = takeNote(Date.now());
  sizeSelect.value = String(settings.size);
  if (saved !== null) {
    seatsChosen = true;
  }
  if (location.hash.length <= 1 || !openHash()) newGame();
  if (carried !== null) setTimeout(() => announce(carried), 1000);
  return controller;
}
