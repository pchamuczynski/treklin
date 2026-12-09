/**
 * One row per person you follow or who follows you.
 * Friends are left out: a friendship already means you follow each other.
 */
export const mergeFollows = (following, followers, friends) => {
  const friendIds = new Set(friends.map((person) => person.id));
  const merged = new Map();

  const add = (person, youFollow, followsYou) => {
    if (friendIds.has(person.id) || person.friendship === 'friends') return;
    const current = merged.get(person.id);
    if (current) {
      current.youFollow = current.youFollow || youFollow;
      current.followsYou = current.followsYou || followsYou;
      current.following = current.youFollow;
      return;
    }
    merged.set(person.id, {
      ...person,
      youFollow,
      followsYou,
      following: youFollow,
    });
  };

  for (const person of following) add(person, true, false);
  for (const person of followers) add(person, Boolean(person.following), true);

  return [...merged.values()].map((person) => ({
    ...person,
    direction:
      person.youFollow && person.followsYou ? 'You follow each other' : person.youFollow ? 'You follow them' : 'Follows you',
  }));
};

/**
 * One list of invitations that are still waiting.
 * Received invitations come first, because they can be accepted or rejected.
 */
export const pendingInvitations = (received, sent) => {
  const rows = new Map();
  for (const person of received) {
    rows.set(person.id, { ...person, friendship: 'received', canView: false, direction: 'Invitation received' });
  }
  for (const person of sent) {
    if (rows.has(person.id)) continue;
    rows.set(person.id, { ...person, friendship: 'sent', canView: false, direction: 'Invitation sent' });
  }
  return [...rows.values()];
};
