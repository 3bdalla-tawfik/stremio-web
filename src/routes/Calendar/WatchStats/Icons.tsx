import React from 'react';

type Props = { className?: string };

export const FlameIcon = ({ className }: Props) => (
    <svg className={className} viewBox={'0 0 24 24'} aria-hidden={true}>
        <path fill={'currentColor'} d={'M12.6 1.5c.6 3.4-1 5.3-2.7 7.2C8.300 10.500 6 12.400 6 15.800 6 19.400 8.700 22.500 12 22.500s6.500-2.800 6.500-6.700c0-2.600-1.200-4.700-2.500-6.300-.3 1.300-.9 2.200-1.900 2.700.6-3.700-.1-7.900-1.500-10.700Z'} />
        <path fill={'#ffe08a'} d={'M12.200 12.500c.1 1.700-2.500 2.700-2.500 5.200 0 1.700 1.100 3 2.500 3s2.600-1.200 2.600-2.900c0-2.300-1.700-3.300-2.600-5.300Z'} />
    </svg>
);

export const PeopleIcon = ({ className }: Props) => (
    <svg className={className} viewBox={'0 0 24 24'} fill={'currentColor'} aria-hidden={true}>
        <circle cx={'8.500'} cy={'8'} r={'3.800'} />
        <path d={'M1.500 19.500c0-3.900 3.100-6.500 7-6.500s7 2.600 7 6.500Z'} />
        <circle cx={'17'} cy={'9'} r={'3'} />
        <path d={'M17.300 19.500h5.200c0-3.300-2.300-5.500-5.500-5.500-.6 0-1.200.1-1.700.3 1.300 1.300 2 3.100 2 5.200Z'} />
    </svg>
);
