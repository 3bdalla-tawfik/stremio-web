import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VoicePerson } from './model';
import {
    LOOK, OVERLAY, POSITIONS, positionOf, trackSpeakers, visiblePeople, type Look, type OverlaySettings, type Position,
} from './overlayModel';
import useOverlayDrag from './useOverlayDrag';
import VoicePeople from './VoicePeople';
import styles from './overlayControls.less';

type Props = { settings: OverlaySettings; onChange: (changes: Partial<OverlaySettings>) => void };

const POSITION_TEXT: Record<Position, readonly [string, string]> = {
    topLeft: ['WATCH_PARTY_OVERLAY_TOP_LEFT', 'Top left'],
    top: ['WATCH_PARTY_OVERLAY_TOP', 'Top'],
    topRight: ['WATCH_PARTY_OVERLAY_TOP_RIGHT', 'Top right'],
    left: ['WATCH_PARTY_OVERLAY_LEFT', 'Left'],
    right: ['WATCH_PARTY_OVERLAY_RIGHT', 'Right'],
    bottomLeft: ['WATCH_PARTY_OVERLAY_BOTTOM_LEFT', 'Bottom left'],
    bottom: ['WATCH_PARTY_OVERLAY_BOTTOM', 'Bottom'],
    bottomRight: ['WATCH_PARTY_OVERLAY_BOTTOM_RIGHT', 'Bottom right'],
};
const LOOK_TEXT: Record<Look, readonly [string, string]> = {
    [LOOK.names]: ['WATCH_PARTY_OVERLAY_NAMES', 'Avatars and names'],
    [LOOK.avatars]: ['WATCH_PARTY_OVERLAY_AVATARS', 'Avatars only'],
    [LOOK.compact]: ['WATCH_PARTY_OVERLAY_COMPACT', 'Names only'],
};
const POSITION_NAMES = Object.keys(POSITION_TEXT) as Position[];

// The preview plays a short conversation: each entry is who talks during one step.
const SAMPLE = { stepMs: 1500, tickMs: 250, talking: ['1', '2', '1', null, null, null], scale: 0.62 } as const;
const PEOPLE = [{ id: '1', name: 'Sam' }, { id: '2', name: 'Alex' }] as const;
const sampleAt = (now: number): VoicePerson[] => {
    const talking = SAMPLE.talking[Math.floor(now / SAMPLE.stepMs) % SAMPLE.talking.length];
    return PEOPLE.map((person) => ({ ...person, avatar: null, speaking: person.id === talking }));
};

// Follows the settings exactly like the real overlay does.
function useSampleConversation({ everyone, hideAfterSeconds }: OverlaySettings) {
    const [people, setPeople] = useState<{ all: VoicePerson[]; visible: VoicePerson[] }>({ all: sampleAt(0), visible: sampleAt(0) });
    useEffect(() => {
        const startedAt = performance.now();
        let spokeAt: ReadonlyMap<string, number> = new Map();
        const update = () => {
            const now = performance.now() - startedAt;
            const all = sampleAt(now);
            spokeAt = trackSpeakers(spokeAt, all, now);
            setPeople({ all, visible: visiblePeople(all, spokeAt, { everyone, hideAfterSeconds }, now) });
        };
        update();
        const timer = window.setInterval(update, SAMPLE.tickMs);
        return () => window.clearInterval(timer);
    }, [everyone, hideAfterSeconds]);
    return people;
}

type ChoiceProps<Value> = { label: string; value: Value; choices: readonly { value: Value; label: string }[]; onChange: (value: Value) => void };

function Choice<Value extends string | number | boolean>({ label, value, choices, onChange }: ChoiceProps<Value>) {
    return (
        <div className={styles.field}>
            <span>{label}</span>
            <div className={styles.segments} role={'group'} aria-label={label}>
                {choices.map((choice) => (
                    <button key={String(choice.value)} type={'button'} aria-pressed={choice.value === value} onClick={() => onChange(choice.value)}>
                        {choice.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

type SliderProps = { label: string; value: number; range: { min: number; max: number; step: number }; onChange: (value: number) => void };

function Slider({ label, value, range, onChange }: SliderProps) {
    const filled = (value - range.min) / (range.max - range.min) * 100;
    return (
        <label className={styles.field}>
            <span>{label}</span>
            <input type={'range'} {...range} value={value} aria-valuetext={`${value}%`} style={{ '--filled': `${filled}%` } as React.CSSProperties}
                onChange={(event) => onChange(Number(event.currentTarget.value))} />
            <output>{value}%</output>
        </label>
    );
}

function Stage({ settings, onChange }: Props) {
    const { t } = useTranslation();
    const { all, visible } = useSampleConversation(settings);
    const { area, box, boxProps, dragging, place } = useOverlayDrag(settings, onChange);
    const current = positionOf(place);
    const hidden = visible.length === 0;
    return (
        <div className={styles.stage}>
            <div ref={area} className={styles.area}>
                {POSITION_NAMES.map((name) => {
                    const { x, y } = POSITIONS[name];
                    const label = t(POSITION_TEXT[name][0], { defaultValue: POSITION_TEXT[name][1] });
                    return (
                        <button key={name} type={'button'} className={styles.spot} title={label} aria-label={label} aria-pressed={name === current}
                            style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onClick={() => onChange(POSITIONS[name])} />
                    );
                })}
                <div ref={box} className={`${styles.box} ${dragging ? styles.dragging : ''} ${hidden ? styles.hidden : ''}`} {...boxProps}>
                    <VoicePeople people={hidden ? all : visible} settings={{ ...settings, size: settings.size * SAMPLE.scale }} />
                </div>
            </div>
            <div className={styles.seekBar} aria-hidden={true} />
        </div>
    );
}

// Settings of the overlay that shows who is talking. The preview is a small player: drag the overlay where it should be.
export default function OverlayControls({ settings, onChange }: Props) {
    const { t } = useTranslation();
    return (
        <div className={styles.controls}>
            <label className={styles.switch}>
                <span>{t('WATCH_PARTY_OVERLAY', { defaultValue: 'Show who is talking over the movie' })}</span>
                <input type={'checkbox'} role={'switch'} checked={settings.enabled} onChange={(event) => onChange({ enabled: event.currentTarget.checked })} />
            </label>
            {settings.enabled && (
                <>
                    <Stage settings={settings} onChange={onChange} />
                    <small>{t('WATCH_PARTY_OVERLAY_DRAG_HINT', { defaultValue: 'Drag the names, or click a dot. A faded overlay is hidden because nobody talks.' })}</small>
                    <Choice label={t('WATCH_PARTY_OVERLAY_LOOK', { defaultValue: 'Look' })} value={settings.look}
                        choices={OVERLAY.looks.map((look) => ({ value: look, label: t(LOOK_TEXT[look][0], { defaultValue: LOOK_TEXT[look][1] }) }))}
                        onChange={(look) => onChange({ look })} />
                    <Choice label={t('WATCH_PARTY_OVERLAY_PEOPLE', { defaultValue: 'Show' })} value={settings.everyone}
                        choices={[
                            { value: false, label: t('WATCH_PARTY_OVERLAY_TALKING', { defaultValue: 'People talking' }) },
                            { value: true, label: t('WATCH_PARTY_OVERLAY_EVERYONE', { defaultValue: 'Whole call' }) },
                        ]}
                        onChange={(everyone) => onChange({ everyone })} />
                    <Choice label={t('WATCH_PARTY_OVERLAY_HIDE', { defaultValue: 'Hide after' })} value={settings.hideAfterSeconds}
                        choices={OVERLAY.hideChoices.map((seconds) => ({
                            value: seconds,
                            label: seconds === 0 ? t('WATCH_PARTY_OVERLAY_NEVER', { defaultValue: 'Never' }) :
                                t('WATCH_PARTY_BUFFER_SECONDS', { defaultValue: '{{seconds}} s', seconds }),
                        }))}
                        onChange={(hideAfterSeconds) => onChange({ hideAfterSeconds })} />
                    <Slider label={t('WATCH_PARTY_OVERLAY_SIZE', { defaultValue: 'Size' })} value={settings.size} range={OVERLAY.size}
                        onChange={(size) => onChange({ size })} />
                    <Slider label={t('WATCH_PARTY_OVERLAY_OPACITY', { defaultValue: 'Opacity' })} value={settings.opacity} range={OVERLAY.opacity}
                        onChange={(opacity) => onChange({ opacity })} />
                </>
            )}
        </div>
    );
}
