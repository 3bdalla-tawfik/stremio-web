import React, { useId } from 'react';
import styles from './tabs.less';

export type Tab<Name extends string> = { name: Name; label: string; content: React.ReactNode };
type Props<Name extends string> = { label: string; tabs: Tab<Name>[]; selected: Name; onSelect: (name: Name) => void };

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

// Tabs of the party dialog. Only the content scrolls.
export default function Tabs<Name extends string>({ label, tabs, selected, onSelect }: Props<Name>) {
    const id = useId();
    const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
        const step = STEPS[event.key];
        if (step === undefined) return;
        const next = (index + step + tabs.length) % tabs.length;
        onSelect(tabs[next].name);
        (event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
    };
    return (
        <>
            <div className={styles.tabs} role={'tablist'} aria-label={label}>
                {tabs.map((tab, index) => (
                    <button key={tab.name} type={'button'} role={'tab'} id={`${id}-${tab.name}`} aria-controls={`${id}-panel`}
                        aria-selected={tab.name === selected} tabIndex={tab.name === selected ? 0 : -1}
                        onClick={() => onSelect(tab.name)} onKeyDown={(event) => onKeyDown(event, index)}>
                        {tab.label}
                    </button>
                ))}
            </div>
            <div key={selected} className={styles.panel} role={'tabpanel'} id={`${id}-panel`} aria-labelledby={`${id}-${selected}`}>
                {tabs.find(({ name }) => name === selected)?.content}
            </div>
        </>
    );
}
