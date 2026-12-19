/** Conversation memory sent with each question. Pure, so it runs under node --test. */

// What is replayed to the model as memory: the newest turns only, within the
// same budget the server enforces (MAX_HISTORY_MESSAGES / MAX_HISTORY_CHARS).
export const MAX_REPLAY_MESSAGES = 20;
export const MAX_REPLAY_CHARS = 12000;

/** The recent part of a conversation, oldest first, starting with a question. */
export function replayHistory(messages) {
    const kept = [];
    let budget = MAX_REPLAY_CHARS;
    const usable = messages.filter((m) => !m.failed && !m.pending && m.content.trim()).slice(-MAX_REPLAY_MESSAGES);
    for (let i = usable.length - 1; i >= 0; i -= 1) {
        const content = usable[i].content.trim();
        if (content.length > budget) break;
        budget -= content.length;
        kept.unshift({ role: usable[i].role, content });
    }
    while (kept.length && kept[0].role !== 'user') kept.shift();
    return kept;
}
