import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '@stremio/stremio-icons/react';
import { generatePath, matchPath, matchRoutes, useLocation, useNavigate } from 'react-router';
import useToast from 'stremio/common/Toast/useToast';
import useLiveRef from 'stremio/common/useLiveRef';
import { LEGACY_META_DETAILS_PATH, META_DETAILS_PATH, PLAYER_PATH } from '../router/getBackFallback';
import { getRoomClient, logPartyFailure, PARTY_UNAVAILABLE } from './firebaseRoom';
import { BOT_PROBLEM, BotError } from './discord/model';
import ServerPanel from './discord/ServerPanel';
import useJoinLink from './discord/useJoinLink';
import {
    getDiscordServer, getOverlaySettings, getPartyName, getPartyPhoto, getReadyChecks, getRecentParties, getVoiceSettings, markPartyUnavailable,
    rememberParty, saveDiscordServer, saveOverlaySettings, savePartyName, savePartyPhoto, saveReadyChecks, saveVoiceSettings,
} from './localPartySettings';
import playChime from './chime';
import { HostGone, NewHostPopup } from './Handover';
import MemberList, { initialOf } from './MemberList';
import Section from './Section';
import Tabs from './Tabs';
import type { ScreenText } from './text/model';
import UpdateNotice, { DownloadLink } from './update/UpdateNotice';
import useUpdate, { ownVersion } from './update/useUpdate';
import {
    MEMBER, NO_PERMISSIONS, PARTY, PARTY_CONFIGURATION_REQUIRED, REACTION, STATUS,
    canControl, getPartyMedia, hostOnline as isHostOnline, normalizeCode, openReadyCheck, sameMedia, validCode, validReaction,
    type Media, type Member, type PartyStatus, type Permissions, type PlaybackIntent, type Room,
} from './model';
import { MemberAvatar, PhotoControls, PhotoViewer } from './MemberPhoto';
import { PhotoError, preparePhoto, type SharedPhoto } from './photo';
import ReactionBursts, { type Burst } from './ReactionBursts';
import DiscordPanel from './voice/DiscordPanel';
import type { VoiceSettings } from './voice/model';
import OverlayControls from './voice/OverlayControls';
import type { OverlaySettings } from './voice/overlayModel';
import VoiceControls from './voice/VoiceControls';
import useDiscordConnection from './voice/useDiscordConnection';
import styles from './styles.less';

type Session = { code: string; uid: string; host: boolean };
type Start = () => { media: Media; position: number };
type Selection = { key: string; media: Media };
type PartyState = {
    code: string | null;
    uid: string | null;
    room: Room | null;
    isHost: boolean;
    members: Record<string, Member>;
    connected: boolean;
    permissions: Permissions;
    voice: VoiceSettings;
    overlay: OverlaySettings;
    changeOverlay: (changes: Partial<OverlaySettings>) => void;
    now: () => number;
    open: (start?: Start) => void;
    // Posts the open title on Discord, in a new party if there is none.
    shareToDiscord: () => void;
    reportMovie: (key: string, media: Media) => void;
    publish: (intent: PlaybackIntent) => boolean;
    react: (emoji: string) => boolean;
    // Returns whether everyone sees it.
    showText: (text: Pick<ScreenText, 'text' | 'style' | 'seconds'>) => Promise<boolean>;
    // Whether this host asks everyone before a title starts.
    readyChecks: boolean;
    askReady: () => void;
    answerReady: () => void;
    // Tells the party how long the opened video is, in milliseconds.
    reportVideo: (duration: number) => void;
    setStatus: (status: PartyStatus) => void;
};

const PartyContext = createContext<PartyState | null>(null);
const serverNow = () => getRoomClient().now();
const mediaRoutes = [META_DETAILS_PATH, LEGACY_META_DETAILS_PATH, PLAYER_PATH].map((path) => ({ path }));
const TAB = { party: 'party', discord: 'discord', me: 'me' } as const;
type TabName = typeof TAB[keyof typeof TAB];
const DISCORD_SECTIONS = 'watch-party-discord';
const HOST_TOAST_MS = 5000;
const READY_RETRY_MS = 5000;

export function useParty() {
    const party = useContext(PartyContext);
    if (party === null) throw new Error('PartyProvider must wrap the player.');
    return party;
}

export function PartyProvider({ children }: React.PropsWithChildren) {
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    const start = useRef<Start | undefined>(undefined);
    const [session, setSession] = useState<Session | null>(null);
    const [room, setRoom] = useState<Room | null>(null);
    const [members, setMembers] = useState<Record<string, Member>>({});
    const [connected, setConnected] = useState(false);
    const [status, setStatus] = useState<PartyStatus>(STATUS.loading);
    const [error, setError] = useState('');
    const [pending, setPending] = useState(false);
    const [codeInput, setCodeInput] = useState('');
    const [dialogOpen, setDialogOpen] = useState(false);
    const [ownName, setOwnName] = useState(getPartyName);
    const [ownPhoto, setOwnPhoto] = useState(getPartyPhoto);
    const [nameInput, setNameInput] = useState(ownName);
    const [recent, setRecent] = useState(getRecentParties);
    const [copied, setCopied] = useState(false);
    const [movie, setMovie] = useState<Selection | null>(null);
    const [sharing, setSharing] = useState(false);
    const [failedSelection, setFailedSelection] = useState<string | null>(null);
    const [photos, setPhotos] = useState<Record<string, SharedPhoto>>({});
    const [viewedPhoto, setViewedPhoto] = useState<{ photo: string; name: string } | null>(null);
    const [bursts, setBursts] = useState<Burst[]>([]);
    const [voice, setVoice] = useState(getVoiceSettings);
    const [overlay, setOverlay] = useState(getOverlaySettings);
    const [server, setServer] = useState(getDiscordServer);
    const [shared, setShared] = useState(false);
    const [linkedCode, setLinkedCode] = useState<string | null>(null);
    const discord = useDiscordConnection(dialogOpen);
    useJoinLink(setLinkedCode);
    const seenReactions = useRef<Record<string, number>>({});
    const lastReaction = useRef(0);
    const followed = useRef<{ code: string; revision: number } | null>(null);
    const lastSharedSelection = useRef<string | null>(null);
    const previousSubscription = useRef<Session | null>(null);
    const writing = useRef(false);
    const leaving = useRef(false);
    const running = useRef(false);
    const update = useUpdate();
    const toast = useToast();
    const [tab, setTab] = useState<TabName>(TAB.party);
    const [readyChecks, setReadyChecks] = useState(getReadyChecks);
    // Name of the person who handed the party to this one, while the popup shows.
    const [handedOverBy, setHandedOverBy] = useState<string | null>(null);
    const knownHost = useRef<{ session: Session; host: string } | null>(null);
    const tookOver = useRef(false);
    const lastReadyAsk = useRef(0);
    const reportedVideo = useRef('');
    // The host can change during the party.
    const isHost = session !== null && (room ? room.host === session.uid : session.host);
    const permissions = session ? members[session.uid]?.permissions ?? NO_PERMISSIONS : NO_PERMISSIONS;
    const selectedMedia = useMemo(() => {
        const match = matchRoutes(mediaRoutes, location)?.[0];
        if (!match) return null;
        const { type, id, videoId } = match.params;
        return getPartyMedia(type, id, videoId) ?? (movie?.key === location.key ? movie.media : null);
    }, [location, movie]);
    const reportMovie = useCallback((key: string, media: Media) => {
        setMovie((current) => current?.key === key && sameMedia(current.media, media) ? current : { key, media });
    }, []);

    const open = useCallback((getStart?: Start) => {
        start.current = getStart;
        setCopied(false);
        setDialogOpen(true);
        if (!dialog.current?.open) dialog.current?.showModal();
    }, []);

    const openMedia = useCallback((media: Media, replace = false) => {
        const path = generatePath(META_DETAILS_PATH, {
            type: media.type,
            id: encodeURIComponent(media.id),
            videoId: encodeURIComponent(media.videoId),
        });
        if (location.pathname !== path) navigate(path, { replace, state: { [PARTY.pickerStateKey]: true } });
        dialog.current?.close();
    }, [location.pathname, navigate]);

    const addBurst = useCallback((burst: Burst) => {
        setBursts((current) => [...current.slice(1 - REACTION.maxBursts), burst]);
    }, []);
    const removeBurst = useCallback((id: string) => {
        setBursts((current) => current.filter((burst) => burst.id !== id));
    }, []);

    const clearSession = useCallback(() => {
        previousSubscription.current = null;
        followed.current = null;
        lastSharedSelection.current = null;
        seenReactions.current = {};
        setSession(null);
        setRoom(null);
        setMembers({});
        setPhotos({});
        setViewedPhoto(null);
        setHandedOverBy(null);
        reportedVideo.current = '';
        setConnected(false);
        setFailedSelection(null);
        setStatus(STATUS.loading);
    }, []);

    useEffect(() => {
        if (!session) return;
        const close = (message: string) => {
            if (leaving.current || previousSubscription.current !== session) return;
            clearSession();
            setRecent(markPartyUnavailable(session.code));
            setError(message);
            open();
        };
        // Own reactions play locally when sent. Stale ones (joining late, reconnecting) are only recorded.
        const announceReactions = (updated: Record<string, Member>) => {
            Object.entries(updated).forEach(([uid, { name, reaction }]) => {
                if (uid === session.uid || !reaction || seenReactions.current[uid] === reaction.at) return;
                seenReactions.current[uid] = reaction.at;
                if (serverNow() - reaction.at > REACTION.freshMs || !validReaction(reaction.emoji)) return;
                const sender = name || t('WATCH_PARTY_SOMEONE', { defaultValue: 'Someone' });
                addBurst({
                    id: `${uid}:${reaction.at}`,
                    emoji: reaction.emoji,
                    label: t('WATCH_PARTY_REACTED', { defaultValue: '{{name}} reacted', name: sender }),
                });
            });
        };
        const unsubscribe = getRoomClient().watch(session.code, session.uid, session.host, (snapshot) => {
            if (!snapshot || snapshot.endedAt !== null) {
                close(t('WATCH_PARTY_ENDED', { defaultValue: 'This party has ended.' }));
            } else if (previousSubscription.current === session) {
                setRoom(snapshot);
            }
        }, (updated) => {
            if (previousSubscription.current !== session) return;
            if (updated[session.uid]?.status !== MEMBER.active) {
                close(t('WATCH_PARTY_REMOVED', { defaultValue: 'You were removed from the party, or the party ended.' }));
            } else {
                setMembers(updated);
                announceReactions(updated);
            }
        }, (available) => {
            if (previousSubscription.current === session) setConnected(available);
        }, (failure) => {
            logPartyFailure('subscription', failure);
            close(t('WATCH_PARTY_REMOVED', { defaultValue: 'You were removed from the party, or the party ended.' }));
        });
        return unsubscribe;
    }, [session, clearSession, open, addBurst, t]);

    useEffect(() => {
        if (!session) return;
        // Without photos the party still works, so a failure only leaves the initials in place.
        return getRoomClient().watchPhotos(session.code, setPhotos, (failure) => logPartyFailure('photo subscription', failure));
    }, [session]);

    const changeVoice = (changes: Partial<VoiceSettings>) => {
        const next = { ...voice, ...changes };
        setVoice(next);
        saveVoiceSettings(next);
    };
    const changeOverlay = (changes: Partial<OverlaySettings>) => {
        const next = { ...overlay, ...changes };
        setOverlay(next);
        saveOverlaySettings(next);
    };

    const createdAt = room?.createdAt;
    useEffect(() => {
        if (createdAt === undefined || !session) return;
        const timer = window.setTimeout(() => {
            clearSession();
            setRecent(markPartyUnavailable(session.code));
            setError(t('WATCH_PARTY_EXPIRED', { defaultValue: 'This party has expired.' }));
            open();
        }, Math.max(0, createdAt + PARTY.maxRoomAge - serverNow()));
        return () => window.clearTimeout(timer);
    }, [createdAt, session, connected, clearSession, open, t]);

    useEffect(() => {
        if (!session || !room?.media) return;
        const previous = followed.current;
        if (previous?.code === session.code && previous.revision === room.mediaRevision) return;
        // Hosts are remembered too, so one who hands over stays in the player.
        followed.current = { code: session.code, revision: room.mediaRevision };
        if (!isHost) openMedia(room.media, previous?.code === session.code);
    }, [session, room, isHost, openMedia]);

    const selectionKey = session && selectedMedia ? JSON.stringify([session.code, location.key, selectedMedia]) : null;
    useEffect(() => {
        const previous = knownHost.current;
        knownHost.current = session && room ? { session, host: room.host } : null;
        if (!session || !room || previous?.session !== session || previous.host === room.host) return;
        const nameOf = (uid: string) => members[uid]?.name || t('WATCH_PARTY_SOMEONE', { defaultValue: 'Someone' });
        if (room.host !== session.uid) {
            toast.show({ type: 'info', title: t('WATCH_PARTY_HOST_CHANGED', { defaultValue: '{{name}} is the host now', name: nameOf(room.host) }), timeout: HOST_TOAST_MS });
            return;
        }
        // The page that is open now was not chosen for everyone.
        lastSharedSelection.current = selectionKey;
        const asked = tookOver.current;
        tookOver.current = false;
        if (asked) {
            toast.show({ type: 'success', title: t('WATCH_PARTY_NEW_HOST', { defaultValue: 'You are the host now' }), timeout: HOST_TOAST_MS });
            return;
        }
        setHandedOverBy(nameOf(previous.host));
        try {
            playChime();
        } catch (failure) {
            // The popup tells the same.
            logPartyFailure('new host sound', failure);
        }
    }, [session, room, members, selectionKey, toast, t]);

    useEffect(() => {
        if (selectionKey === null) lastSharedSelection.current = null;
        if (!session || !isHost || !connected || !room || !selectedMedia || sharing ||
            selectionKey === failedSelection || selectionKey === lastSharedSelection.current) return;
        lastSharedSelection.current = selectionKey;
        if (sameMedia(room.media, selectedMedia)) return;
        setSharing(true);
        getRoomClient().share(session.code, selectedMedia).catch((failure) => {
            if (previousSubscription.current !== session) return;
            lastSharedSelection.current = null;
            logPartyFailure('share title', failure);
            setFailedSelection(selectionKey);
            setError(t('WATCH_PARTY_SHARE_ERROR', { defaultValue: 'Could not open this title for the party.' }));
            open();
        }).finally(() => setSharing(false));
    }, [session, isHost, connected, room, selectedMedia, sharing, selectionKey, failedSelection, open, t]);

    const run = async (operation: () => Promise<void>, message: string) => {
        if (running.current) return;
        running.current = true;
        setError('');
        setPending(true);
        try {
            await operation();
        } catch (failure) {
            logPartyFailure(message, failure);
            if (failure instanceof BotError) {
                const [key, text] = BOT_PROBLEM[failure.reason];
                setError(t(key, { defaultValue: text }));
                return;
            }
            setError(failure instanceof Error && failure.message === PARTY_CONFIGURATION_REQUIRED ?
                t('WATCH_PARTY_CONFIGURATION_REQUIRED', { defaultValue: PARTY_CONFIGURATION_REQUIRED }) :
                failure instanceof Error && failure.message === PARTY_UNAVAILABLE ?
                    t('WATCH_PARTY_UNAVAILABLE', { defaultValue: PARTY_UNAVAILABLE }) : message);
        } finally {
            running.current = false;
            setPending(false);
        }
    };

    const hostOnline = room !== null && connected && isHostOnline(members[room.host], serverNow(), room.hostSince);

    const publish = useCallback((intent: PlaybackIntent) => {
        if (!session || !room || !connected || (!isHost && !hostOnline) || writing.current || !canControl(isHost, permissions, intent)) return false;
        writing.current = true;
        getRoomClient().publish(session.code, room.mediaRevision, room.playback.revision, intent).catch((failure) => {
            if (previousSubscription.current !== session) return;
            logPartyFailure('playback command', failure);
            setError(t('WATCH_PARTY_PLAYBACK_ERROR', { defaultValue: 'Could not send the playback command. Try again.' }));
            open();
        }).finally(() => { writing.current = false; });
        return true;
    }, [session, room, isHost, hostOnline, permissions, connected, open, t]);

    const react = useCallback((emoji: string) => {
        const sentAt = Date.now();
        if (!session || !connected || !validReaction(emoji) || sentAt - lastReaction.current < REACTION.cooldownMs) return false;
        lastReaction.current = sentAt;
        addBurst({ id: `${session.uid}:${sentAt}`, emoji, label: t('WATCH_PARTY_YOU_REACTED', { defaultValue: 'You reacted' }) });
        // A rejected reaction only affects this burst, so it is logged instead of interrupting playback with the dialog.
        getRoomClient().react(session.code, session.uid, emoji).catch((failure) => logPartyFailure('reaction', failure));
        return true;
    }, [session, connected, addBurst, t]);

    const ownSentName = session ? members[session.uid]?.name : undefined;
    const showText = async ({ text, style, seconds }: Pick<ScreenText, 'text' | 'style' | 'seconds'>) => {
        if (!session || !connected || ownSentName === undefined) return false;
        try {
            // Firestore rules compare the sender with this member's name.
            await getRoomClient().showText(session.code, { text, style, seconds, sender: ownSentName, at: serverNow() });
            return true;
        } catch (failure) {
            logPartyFailure('show text', failure);
            return false;
        }
    };

    const askReady = () => {
        const now = serverNow();
        // The player asks many times a second until the room answers.
        if (!session || !room || !isHost || !connected || openReadyCheck(room) || now - lastReadyAsk.current < READY_RETRY_MS) return;
        lastReadyAsk.current = now;
        getRoomClient().askReady(session.code, { at: now, mediaRevision: room.mediaRevision, revision: room.playback.revision })
            .catch((failure) => logPartyFailure('ready check', failure));
    };

    const answerReady = () => {
        const check = room && openReadyCheck(room);
        if (!session || !connected || !check) return;
        getRoomClient().answerReady(session.code, session.uid, check.at).catch((failure) => {
            logPartyFailure('ready answer', failure);
            toast.show({ type: 'error', title: t('WATCH_PARTY_READY_ERROR', { defaultValue: 'Could not send your answer. Try again.' }), timeout: HOST_TOAST_MS });
        });
    };

    const videoRevision = room?.mediaRevision;
    const reportVideo = useCallback((duration: number) => {
        if (!session || videoRevision === undefined) return;
        const report = JSON.stringify([session.code, videoRevision, Math.round(duration / 1000)]);
        // Players refine the length by a few milliseconds. Every write reaches every member.
        if (reportedVideo.current === report) return;
        reportedVideo.current = report;
        getRoomClient().reportVideo(session.code, session.uid, { mediaRevision: videoRevision, duration }).catch((failure) => {
            reportedVideo.current = '';
            logPartyFailure('video length', failure);
        });
    }, [session, videoRevision]);

    const keepName = (name: string) => {
        savePartyName(name);
        setOwnName(name);
        setNameInput(name);
    };

    const saveName = () => run(async () => {
        const name = nameInput.trim();
        if (session) await getRoomClient().setName(session.code, session.uid, name);
        keepName(name);
    }, t('WATCH_PARTY_NAME_ERROR', { defaultValue: 'Could not save your display name.' }));

    const establish = ({ room: nextRoom, ...nextSession }: Session & { room: Room }, name: string) => {
        leaving.current = false;
        previousSubscription.current = nextSession;
        setRoom(nextRoom);
        setSession(nextSession);
        keepName(name);
        setRecent(rememberParty({ code: nextSession.code, createdAt: nextRoom.createdAt, unavailable: false }));
        // The party works without the photo, so a failure only leaves the initial in place.
        const { code, uid } = nextSession;
        const client = getRoomClient();
        (ownPhoto === null ? client.removePhoto(code, uid) : client.savePhoto(code, uid, ownPhoto))
            .catch((failure) => logPartyFailure('share saved photo', failure));
    };

    const createRoom = async () => {
        const name = nameInput.trim();
        const getStart = start.current ?? (() => ({ media: selectedMedia, position: 0 }));
        const created = await getRoomClient().create(getStart, name);
        establish(created, name);
        return created.code;
    };

    const create = () => run(async () => {
        await createRoom();
    }, t('WATCH_PARTY_CREATE_ERROR', { defaultValue: 'Could not create a party. Check the connection and try again.' }));

    const join = (code: string) => {
        if (!validCode(code)) {
            setError(t('WATCH_PARTY_INVALID_CODE', { defaultValue: 'Enter the 8-character party code.' }));
            return;
        }
        void run(async () => {
            const name = nameInput.trim();
            try {
                const joined = await getRoomClient().join(code, name);
                if (joined.host && joined.room.media) openMedia(joined.room.media);
                establish(joined, name);
            } catch (failure) {
                if (failure instanceof Error && failure.message === PARTY_UNAVAILABLE) setRecent(markPartyUnavailable(code));
                throw failure;
            }
        }, t('WATCH_PARTY_JOIN_ERROR', { defaultValue: 'Could not join. Check the code and your connection, then try again.' }));
    };

    const keepServer = (name: string | null) => {
        saveDiscordServer(name);
        setServer(name);
    };

    const connectServer = (code: string) => run(async () => {
        keepServer(await getRoomClient().linkDiscord(code));
        setShared(false);
    }, t('WATCH_PARTY_BOT_CONNECT_ERROR', { defaultValue: 'Could not connect to the Discord server. Check the connection and try again.' }));

    const postParty = () => run(async () => {
        setShared(false);
        const code = session?.code ?? await createRoom();
        try {
            await getRoomClient().shareToDiscord(code);
        } catch (failure) {
            if (failure instanceof BotError && failure.reason === 'notLinked') keepServer(null);
            throw failure;
        }
        setShared(true);
    }, t('WATCH_PARTY_BOT_SHARE_ERROR', { defaultValue: 'Could not share to Discord. Check the connection and try again.' }));

    const shareToDiscord = () => {
        setTab(TAB.discord);
        open();
        if (server !== null) void postParty();
    };

    // A new title has not been posted yet.
    const sessionCode = session?.code;
    const mediaRevision = room?.mediaRevision;
    useEffect(() => setShared(false), [sessionCode, mediaRevision]);

    const openLinkedParty = (code: string) => {
        if (session?.code === code) {
            if (room?.media) openMedia(room.media);
            return;
        }
        open();
        if (session) {
            setError(t('WATCH_PARTY_LINK_BUSY', { defaultValue: 'You are already in a party. Leave it first, then open the link again.' }));
            return;
        }
        setCodeInput(code);
        join(code);
    };
    const openLink = useLiveRef(openLinkedParty);
    useEffect(() => {
        if (linkedCode === null || pending) return;
        setLinkedCode(null);
        openLink.current(linkedCode);
    }, [linkedCode, pending, openLink]);

    const leave = () => run(async () => {
        if (!session || !room) return;
        const client = getRoomClient();
        leaving.current = true;
        try {
            if (isHost) {
                await client.end(session.code);
                setRecent(markPartyUnavailable(session.code));
            } else {
                if (photos[session.uid]) {
                    await client.removePhoto(session.code, session.uid).catch((failure) => logPartyFailure('remove photo', failure));
                }
                await client.leave(session.code, session.uid);
            }
        } catch (failure) {
            leaving.current = false;
            throw failure;
        }
        clearSession();
        dialog.current?.close();
    }, t('WATCH_PARTY_LEAVE_ERROR', { defaultValue: 'Could not leave the party. Check the connection and try again.' }));

    const keepPhoto = (image: string | null) => {
        setOwnPhoto(image);
        if (!savePartyPhoto(image)) {
            setError(t('WATCH_PARTY_PHOTO_STORAGE', { defaultValue: 'This photo change works now, but could not be saved for next time.' }));
        }
    };

    const addPhoto = (file: File) => run(async () => {
        let image: string;
        try {
            image = await preparePhoto(file);
        } catch (failure) {
            if (!(failure instanceof PhotoError)) throw failure;
            setError(t('WATCH_PARTY_PHOTO_INVALID', { defaultValue: 'Could not read this picture. Try a JPEG or PNG file.' }));
            return;
        }
        if (session) await getRoomClient().savePhoto(session.code, session.uid, image);
        keepPhoto(image);
    }, t('WATCH_PARTY_PHOTO_ERROR', { defaultValue: 'Could not share your photo. Check the connection and try again.' }));

    const removePhoto = () => run(async () => {
        if (session) await getRoomClient().removePhoto(session.code, session.uid);
        keepPhoto(null);
    }, t('WATCH_PARTY_PHOTO_REMOVE_ERROR', { defaultValue: 'Could not remove your photo. Check the connection and try again.' }));

    const takeOver = async () => {
        if (!session) return;
        tookOver.current = true;
        let took = false;
        await run(async () => {
            took = await getRoomClient().takeOver(session.code, session.uid);
            if (!took) setError(t('WATCH_PARTY_HOST_BACK', { defaultValue: 'The host is back, or someone else took over.' }));
        }, t('WATCH_PARTY_TAKE_OVER_ERROR', { defaultValue: 'Could not take over. Check the connection and try again.' }));
        if (took) return;
        tookOver.current = false;
        open();
    };

    const changeReadyChecks = (enabled: boolean) => {
        setReadyChecks(enabled);
        saveReadyChecks(enabled);
        // Nobody should keep waiting for an answer that is no longer needed.
        if (!enabled && session && isHost && room && openReadyCheck(room)) {
            getRoomClient().askReady(session.code, null).catch((failure) => logPartyFailure('cancel ready check', failure));
        }
    };

    const players = Object.values(members).filter((member) => member.status === MEMBER.active);
    const title = t('WATCH_PARTY_TITLE', { defaultValue: 'Watch Party' });
    const inPlayer = matchPath(PLAYER_PATH, location.pathname) !== null;
    const [statusKey, statusText] = connected ? status : STATUS.reconnecting;
    const offline = session !== null && !connected;
    const blocked = pending || offline;
    const subtitle = !session || !room ?
        t('WATCH_PARTY_SUBTITLE', { defaultValue: 'Watch together, in sync' }) :
        !connected ? t('WATCH_PARTY_RECONNECTING_SHORT', { defaultValue: 'Reconnecting…' }) :
            isHost ? t('WATCH_PARTY_HOSTING_COUNT', { defaultValue: 'Hosting · {{count}} watching', count: players.length }) :
                t('WATCH_PARTY_JOINED_COUNT', { defaultValue: 'Joined · {{count}} watching', count: players.length });
    const profileName = ownName || t('WATCH_PARTY_YOUR_PROFILE', { defaultValue: 'Your profile' });

    const hostGone = (floating: boolean) => session && room && !isHost && connected && (
        <HostGone room={room} members={members} now={serverNow} disabled={pending} floating={floating} onTakeOver={() => void takeOver()} />
    );

    const roomPanel = session && room && (
        <>
            {hostGone(false)}
            {room.media === null ? (
                <p role={'status'}>{isHost ?
                    t('WATCH_PARTY_PICK_TITLE', { defaultValue: 'Open a movie or episode to send everyone to its stream picker.' }) :
                    t('WATCH_PARTY_WAIT_FOR_TITLE', { defaultValue: 'Waiting for the host to pick a movie or episode.' })}</p>
            ) : (!connected || inPlayer) && (
                <p role={'status'}>{t(statusKey, { defaultValue: statusText })}</p>
            )}
            {isHost && selectionKey !== null && selectionKey === failedSelection && (
                <button type={'button'} onClick={() => { setError(''); setFailedSelection(null); }}>
                    {t('WATCH_PARTY_RETRY_SHARE', { defaultValue: 'Retry sharing this title' })}
                </button>
            )}
            <MemberList room={room} uid={session.uid} members={members} photos={photos} disabled={blocked} now={serverNow}
                onOpenPhoto={(photo, name) => setViewedPhoto({ photo, name })}
                onPermission={(uid, permission, enabled) => void run(
                    () => getRoomClient().setPermission(session.code, uid, permission, enabled),
                    t('WATCH_PARTY_PERMISSIONS_ERROR', { defaultValue: 'Could not update playback permissions.' }),
                )}
                onHandOver={(uid) => void run(
                    () => getRoomClient().handOver(session.code, uid),
                    t('WATCH_PARTY_HAND_OVER_ERROR', { defaultValue: 'Could not hand over the party. Try again.' }),
                )}
                onKick={(uid) => void run(
                    () => getRoomClient().kick(session.code, uid),
                    t('WATCH_PARTY_KICK_ERROR', { defaultValue: 'Could not remove this guest.' }),
                )} />
            {isHost && (
                <>
                    <label className={styles.setting}>
                        <span>
                            {t('WATCH_PARTY_READY_CHECK', { defaultValue: 'Ready check' })}
                            <small>{t('WATCH_PARTY_READY_CHECK_HINT', { defaultValue: 'Ask everyone, then count down 3, 2, 1' })}</small>
                        </span>
                        <input type={'checkbox'} role={'switch'} checked={readyChecks} onChange={(event) => changeReadyChecks(event.currentTarget.checked)} />
                    </label>
                    <label className={styles.setting}>
                        <span>
                            {t('WATCH_PARTY_PREBUFFER', { defaultValue: 'Prebuffer' })}
                            <small>{t('WATCH_PARTY_PREBUFFER_HINT', { defaultValue: 'Video to load before playing' })}</small>
                        </span>
                        <select value={room.bufferSeconds} disabled={blocked} onChange={(event) => {
                            const seconds = Number(event.currentTarget.value);
                            void run(() => getRoomClient().setBuffer(session.code, seconds), t('WATCH_PARTY_PREBUFFER_ERROR', { defaultValue: 'Could not update the prebuffer.' }));
                        }}>
                            {PARTY.bufferChoices.map((seconds) => <option key={seconds} value={seconds}>{t('WATCH_PARTY_BUFFER_SECONDS', { defaultValue: '{{seconds}} s', seconds })}</option>)}
                        </select>
                    </label>
                </>
            )}
        </>
    );

    const startPanel = (
        <>
            <p className={styles.joiningAs}>
                {ownName ? t('WATCH_PARTY_JOINING_AS', { defaultValue: 'Others see you as {{name}}', name: ownName }) :
                    t('WATCH_PARTY_NO_NAME', { defaultValue: 'You have no display name yet' })}
                <button type={'button'} onClick={() => setTab(TAB.me)}>{t('WATCH_PARTY_EDIT_NAME', { defaultValue: 'Edit' })}</button>
            </p>
            <button className={styles.primary} type={'button'} disabled={pending} onClick={() => void create()}>
                {t('WATCH_PARTY_CREATE', { defaultValue: 'Create party' })}
            </button>
            <form className={styles.row} onSubmit={(event) => { event.preventDefault(); join(normalizeCode(codeInput)); }}>
                <input className={styles.codeInput} autoComplete={'off'} spellCheck={false} value={codeInput}
                    aria-label={t('WATCH_PARTY_CODE', { defaultValue: 'Party code' })} placeholder={t('WATCH_PARTY_CODE', { defaultValue: 'Party code' })}
                    onChange={(event) => setCodeInput(event.target.value)} />
                <button type={'submit'} disabled={pending}>{t('WATCH_PARTY_JOIN', { defaultValue: 'Join' })}</button>
            </form>
            {recent.length > 0 && (
                <section>
                    <h3>{t('WATCH_PARTY_RECENT', { defaultValue: 'Recent parties' })}</h3>
                    <ul className={styles.recent}>
                        {recent.map((entry) => {
                            const expired = entry.createdAt + PARTY.maxRoomAge <= Date.now();
                            return (
                                <li key={entry.code} className={styles.row}>
                                    <span className={styles.code}>{entry.code}</span>
                                    {expired || entry.unavailable ? (
                                        <small>{expired ? t('WATCH_PARTY_RECENT_EXPIRED', { defaultValue: 'Expired' }) :
                                            t('WATCH_PARTY_RECENT_UNAVAILABLE', { defaultValue: 'Unavailable' })}</small>
                                    ) : (
                                        <button type={'button'} disabled={pending} onClick={() => join(entry.code)}
                                            aria-label={t('WATCH_PARTY_REJOIN_CODE', { defaultValue: 'Rejoin party {{code}}', code: entry.code })}>
                                            {t('WATCH_PARTY_REJOIN', { defaultValue: 'Rejoin' })}
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </>
    );

    const on = t('WATCH_PARTY_ON', { defaultValue: 'On' });
    const off = t('WATCH_PARTY_OFF', { defaultValue: 'Off' });
    const reactsToTalk = voice.lowerVolume || (isHost && voice.pause);
    const discordPanel = (
        <div>
            <Section group={DISCORD_SECTIONS} open={true} title={t('WATCH_PARTY_BOT', { defaultValue: 'Discord server' })}
                value={server ?? t('WATCH_PARTY_NOT_CONNECTED', { defaultValue: 'Not connected' })} active={server !== null}>
                <ServerPanel server={server} canShare={room ? room.media !== null : selectedMedia !== null} shared={shared}
                    disabled={blocked} onConnect={connectServer} onShare={() => void postParty()} />
            </Section>
            {room && (
                <Section group={DISCORD_SECTIONS} title={t('WATCH_PARTY_VOICE', { defaultValue: 'When people talk' })} value={reactsToTalk ? on : off} active={reactsToTalk}>
                    <DiscordPanel state={discord.state} onConnect={() => void discord.connect()} hint={isHost ?
                        t('WATCH_PARTY_VOICE_HOST_HINT', { defaultValue: 'Only you, the host, need to connect to pause for everyone. Your own voice counts unless you are muted.' }) :
                        t('WATCH_PARTY_VOICE_GUEST_HINT', { defaultValue: 'This changes only your own volume. The host handles pausing for everyone.' })}>
                        <VoiceControls settings={voice} isHost={isHost} onChange={changeVoice} />
                    </DiscordPanel>
                </Section>
            )}
            <Section group={DISCORD_SECTIONS} title={t('WATCH_PARTY_OVERLAY_TITLE', { defaultValue: 'Names over the movie' })} value={overlay.enabled ? on : off} active={overlay.enabled}>
                <DiscordPanel state={discord.state} onConnect={() => void discord.connect()}
                    hint={t('WATCH_PARTY_OVERLAY_HINT', { defaultValue: 'Only you see this. Move it in the player too, while the controls are visible.' })}>
                    <OverlayControls settings={overlay} onChange={changeOverlay} />
                </DiscordPanel>
            </Section>
        </div>
    );

    const mePanel = (
        <>
            <div className={styles.profile}>
                <MemberAvatar photo={ownPhoto ?? undefined} name={profileName} className={styles.avatar} fallback={initialOf(profileName)}
                    onOpen={() => { if (ownPhoto) setViewedPhoto({ photo: ownPhoto, name: ownName }); }} />
                <PhotoControls hasPhoto={ownPhoto !== null} disabled={blocked} onPick={(file) => void addPhoto(file)} onRemove={() => void removePhoto()} />
            </div>
            <form className={styles.row} onSubmit={(event) => { event.preventDefault(); void saveName(); }}>
                <input value={nameInput} maxLength={PARTY.maxNameLength} aria-label={t('WATCH_PARTY_DISPLAY_NAME', { defaultValue: 'Display name' })}
                    placeholder={t('WATCH_PARTY_DISPLAY_NAME', { defaultValue: 'Display name' })} onChange={(event) => setNameInput(event.target.value)} />
                <button type={'submit'} disabled={blocked || nameInput.trim() === ownName}>{t('WATCH_PARTY_SAVE_NAME', { defaultValue: 'Save name' })}</button>
            </form>
            <small>{t('WATCH_PARTY_PROFILE_HINT', { defaultValue: 'Saved on this device and used in every party.' })}</small>
            {ownVersion !== null && (
                <p className={styles.version}>
                    {update ? t('WATCH_PARTY_UPDATE', { defaultValue: 'Stremio Party {{version}} is ready', version: update.version }) :
                        t('WATCH_PARTY_VERSION', { defaultValue: 'Stremio Party {{version}}', version: ownVersion })}
                    {update && <DownloadLink update={update} />}
                </p>
            )}
        </>
    );

    return (
        <PartyContext.Provider value={{
            code: session?.code ?? null, uid: session?.uid ?? null, room, isHost, members, connected, permissions, voice, overlay, readyChecks,
            changeOverlay, now: serverNow, open, shareToDiscord, reportMovie, publish, react, showText, askReady, answerReady, reportVideo, setStatus,
        }}>
            {children}
            <ReactionBursts bursts={bursts} onDone={removeBurst} />
            {!dialogOpen && hostGone(true)}
            {update && !inPlayer && !dialogOpen && <UpdateNotice update={update} />}
            <dialog className={styles.dialog} ref={dialog} aria-label={title} aria-busy={pending} onClose={() => { setCopied(false); setDialogOpen(false); }}>
                <header className={styles.header}>
                    <div>
                        <h2>{title}</h2>
                        <p className={styles.eyebrow}>
                            {room && <span className={`${styles.liveDot} ${connected ? styles.live : ''}`} aria-hidden={true} />}
                            {subtitle}
                        </p>
                    </div>
                    {session && room && (
                        <button className={`${styles.codeButton} ${copied ? styles.copied : ''}`} type={'button'}
                            title={t('WATCH_PARTY_COPY', { defaultValue: 'Copy code' })} onClick={() => void run(async () => {
                                await navigator.clipboard.writeText(session.code);
                                setCopied(true);
                            }, t('WATCH_PARTY_COPY_ERROR', { defaultValue: 'Could not copy the code. Select it to copy manually.' }))}>
                            <span className={styles.code}>{session.code}</span>
                            <small key={String(copied)} className={styles.swap}>
                                {copied ? t('WATCH_PARTY_COPIED', { defaultValue: 'Copied' }) : t('WATCH_PARTY_COPY', { defaultValue: 'Copy code' })}
                            </small>
                        </button>
                    )}
                    <button className={styles.close} type={'button'} title={t('BUTTON_CLOSE')} aria-label={t('BUTTON_CLOSE')} onClick={() => dialog.current?.close()}>
                        <Icon className={styles.closeIcon} name={'close'} />
                    </button>
                </header>
                {session && !room ? <p role={'status'}>{t('WATCH_PARTY_OPENING', { defaultValue: 'Opening party…' })}</p> : (
                    <Tabs label={title} selected={tab} onSelect={setTab} tabs={[
                        { name: TAB.party, label: t('WATCH_PARTY_TAB_PARTY', { defaultValue: 'Party' }), content: roomPanel || startPanel },
                        { name: TAB.discord, label: t('WATCH_PARTY_TAB_DISCORD', { defaultValue: 'Discord' }), content: discordPanel },
                        { name: TAB.me, label: t('WATCH_PARTY_TAB_ME', { defaultValue: 'Me' }), content: mePanel },
                    ]} />
                )}
                {error && <p role={'alert'}>{error}</p>}
                {session && room && (
                    <footer className={styles.footer}>
                        {room.media !== null && (
                            <button className={styles.primary} type={'button'} onClick={() => { if (room.media) openMedia(room.media); }}>
                                {t('WATCH_PARTY_CHOOSE_STREAM', { defaultValue: 'Choose stream' })}
                            </button>
                        )}
                        <button className={styles.leave} type={'button'} disabled={blocked} onClick={() => void leave()}>
                            {isHost ? t('WATCH_PARTY_END', { defaultValue: 'End party' }) : t('WATCH_PARTY_LEAVE', { defaultValue: 'Leave party' })}
                        </button>
                    </footer>
                )}
            </dialog>
            {handedOverBy !== null && <NewHostPopup from={handedOverBy} onClose={() => setHandedOverBy(null)} />}
            {viewedPhoto !== null && (
                <PhotoViewer photo={viewedPhoto.photo} name={viewedPhoto.name || t('WATCH_PARTY_SOMEONE', { defaultValue: 'Someone' })}
                    onClose={() => setViewedPhoto(null)} />
            )}
        </PartyContext.Provider>
    );
}

