/**
 * Opens the chat corner from anywhere — his Support panel's "Chat with us".
 *
 * It lives here rather than in components/studio/StudioChat.tsx so the studio frame can send it without pulling the
 * corner's code into every page (components/studio/LazyStudioChat.tsx).
 */
export const STUDIO_CHAT_EVENT = 'studio:chat';
