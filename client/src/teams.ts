/** Team colours (Okabe-Ito order, colour-blind safe) and names, by team number 0..7. */
export const TEAM_COLORS: readonly number[] = [0xe69f00, 0x56b4e9, 0x009e73, 0xf0e442, 0x0072b2, 0xd55e00, 0xcc79a7, 0xbbbbbb];
export const TEAM_NAMES: readonly string[] = ['ORANGE', 'SKY', 'GREEN', 'YELLOW', 'BLUE', 'RED', 'PINK', 'GREY'];

export const teamColor = (team: number): number => TEAM_COLORS[team % TEAM_COLORS.length]!;
export const teamName = (team: number): string => TEAM_NAMES[team % TEAM_NAMES.length]!;
export const cssColor = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
