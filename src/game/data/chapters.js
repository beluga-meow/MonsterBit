/**
 * Main-story chapters for Phase 2. Each objective is a pure predicate over the
 * save state so the Journey panel and the tests read the same progress rules.
 */
export const CHAPTERS = [
  {
    id: 'license',
    number: 1,
    title: 'The MonsterDex License',
    summary: 'A Rookie Trainer cannot leave Bitville without a license. Examiner Orla has three questions and very little patience.',
    objectives: [
      {
        id: 'meet_examiner',
        label: 'Visit the Licensing Office and speak with Examiner Orla',
        check: (state) => Boolean(state.quests?.dex_exam) || Boolean(state.flags?.dex_license),
      },
      {
        id: 'pass_exam',
        label: 'Pass the MonsterDex examination (2 of 3 correct)',
        check: (state) => Boolean(state.flags?.dex_license),
      },
    ],
  },
  {
    id: 'meadow',
    number: 2,
    title: 'Guardian of the Meadow',
    summary: 'Route 1 leads to Verdantia Meadows, where Warden Sil keeps the gate and tests every trainer who asks to pass.',
    objectives: [
      {
        id: 'cross_route1',
        label: 'Cross Route 1 to Verdantia Meadows',
        check: (state) => Boolean(state.flags?.visited_route1) || Boolean(state.flags?.visited_verdantia),
      },
      {
        id: 'help_sil',
        label: 'Help Warden Sil calm the meadow',
        check: (state) => Boolean(state.quests?.gatekeeper_favour?.completed),
      },
      {
        id: 'meadow_badge',
        label: 'Defeat Guardian Sil for the Meadow Badge',
        check: (state) => Boolean(state.inventory?.meadow_badge),
      },
    ],
  },
  {
    id: 'mystic',
    number: 3,
    title: 'Guardian of the Mystic',
    summary: 'Beyond Route 2, Mystic Forest keeps its own Guardian. Earn the Mystic Badge and the old trees will remember you.',
    objectives: [
      {
        id: 'cross_route2',
        label: 'Cross Route 2 beneath the old trees',
        check: (state) => Boolean(state.flags?.visited_route2),
      },
      {
        id: 'reach_mystic',
        label: 'Reach Mystic Forest',
        check: (state) => Boolean(state.flags?.visited_mystic),
      },
      {
        id: 'mystic_badge',
        label: 'Defeat Guardian Ione for the Mystic Badge',
        check: (state) => Boolean(state.inventory?.mystic_badge),
      },
    ],
  },
];

/** Chapter-by-chapter objective status for the Journey panel. */
export function chapterProgress(state) {
  return CHAPTERS.map((chapter) => {
    const objectives = chapter.objectives.map((objective) => ({
      ...objective,
      done: Boolean(objective.check(state)),
    }));
    return {
      ...chapter,
      objectives,
      completed: objectives.every((objective) => objective.done),
    };
  });
}

/** The first unfinished chapter, or the final chapter once the story is done. */
export function currentChapter(state) {
  const progress = chapterProgress(state);
  return progress.find((chapter) => !chapter.completed) || progress[progress.length - 1];
}
