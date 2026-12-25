import React from 'react';
import styles from './section.less';

type Props = React.PropsWithChildren<{
    title: string;
    // Short current state, shown next to the title.
    value?: string;
    active?: boolean;
    open?: boolean;
    // Sections with the same group close each other.
    group: string;
}>;

// A foldable part of the party dialog.
export default function Section({ title, value, active = false, open = false, group, children }: Props) {
    return (
        <details className={styles.section} name={group} open={open}>
            <summary>
                <span className={styles.title}>{title}</span>
                {value && <span className={`${styles.value} ${active ? styles.active : ''}`}>{value}</span>}
            </summary>
            <div className={styles.content}>{children}</div>
        </details>
    );
}
