/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type GlobalEmoji = {
	name: string;
	host: string | null;
};

export const GLOBAL_EMOJI_RECENT_STORAGE_KEY = 'globalEmojiPickerRecent';
const MAX_RECENT_GLOBAL_EMOJIS = 20;

const EMOJI_NAME_REGEX = /^[A-Za-z0-9_+-]+$/;
const HOST_REGEX = /^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;
const EMOJI_PATH_REGEX = /^\/emoji\/([^/]+)$/;
const EMOJI_EXT_REGEX = /^(.+)\.(?:webp|png|gif|apng|avif|svg|jpe?g)$/i;

function normalizeHost(rawHost: string): string | null {
	const lower = rawHost.toLowerCase();
	if (lower.length === 0 || lower.length > 253) return null;
	return HOST_REGEX.test(lower) ? lower : null;
}

function parseEmojiUrl(trimmed: string): GlobalEmoji | null {
	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return null;
	}

	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (url.pathname.startsWith('/proxy/')) return null;

	const urlHost = normalizeHost(url.hostname);
	if (urlHost == null) return null;

	const pathMatch = EMOJI_PATH_REGEX.exec(url.pathname);
	if (pathMatch == null) return null;

	let fileName: string;
	try {
		fileName = decodeURIComponent(pathMatch[1]);
	} catch {
		return null;
	}

	const extMatch = EMOJI_EXT_REGEX.exec(fileName);
	if (extMatch == null) return null;

	const baseName = extMatch[1];
	if (baseName.includes('@')) {
		const parts = baseName.split('@');
		if (parts.length !== 2) return null;
		const [emojiName, embeddedHost] = parts;
		if (!EMOJI_NAME_REGEX.test(emojiName)) return null;
		if (embeddedHost === '.') {
			return { name: emojiName, host: urlHost };
		}
		const normalizedEmbeddedHost = normalizeHost(embeddedHost);
		if (normalizedEmbeddedHost == null) return null;
		return { name: emojiName, host: normalizedEmbeddedHost };
	}

	if (!EMOJI_NAME_REGEX.test(baseName)) return null;
	return { name: baseName, host: urlHost };
}

export function parseGlobalEmoji(input: string): GlobalEmoji | null {
	const trimmed = input.trim();
	if (trimmed === '') return null;

	if (/^https?:\/\//i.test(trimmed)) {
		return parseEmojiUrl(trimmed);
	}

	if (/[\s/]/.test(trimmed)) return null;

	let body = trimmed;
	if (body.startsWith(':') || body.endsWith(':')) {
		if (!body.startsWith(':') || !body.endsWith(':') || body.length < 3) {
			return null;
		}
		body = body.slice(1, -1);
	}

	if (body.includes(':')) return null;

	if (body.includes('@')) {
		const parts = body.split('@');
		if (parts.length !== 2) return null;
		const [emojiName, rawHost] = parts;
		if (!EMOJI_NAME_REGEX.test(emojiName)) return null;
		const normalizedHost = normalizeHost(rawHost);
		if (normalizedHost == null) return null;
		return { name: emojiName, host: normalizedHost };
	}

	if (!EMOJI_NAME_REGEX.test(body)) return null;
	return { name: body, host: null };
}

export function formatGlobalEmojiCode(emoji: GlobalEmoji): string {
	return emoji.host != null ? `:${emoji.name}@${emoji.host}:` : `:${emoji.name}:`;
}

export function parseGlobalEmojiList(input: string): { emojis: GlobalEmoji[]; invalid: string[] } {
	const tokens = input
		.split(/[\s,]+/)
		.filter(token => token !== '');

	const emojis: GlobalEmoji[] = [];
	const invalid: string[] = [];
	const seen = new Set<string>();

	for (const token of tokens) {
		const parsed = parseGlobalEmoji(token);
		if (parsed == null) {
			invalid.push(token);
			continue;
		}
		const code = formatGlobalEmojiCode(parsed);
		if (seen.has(code)) continue;
		seen.add(code);
		emojis.push(parsed);
	}

	return { emojis, invalid };
}

export function loadRecentGlobalEmojis(): GlobalEmoji[] {
	try {
		const raw = window.localStorage.getItem(GLOBAL_EMOJI_RECENT_STORAGE_KEY);
		if (raw == null) return [];
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const result: GlobalEmoji[] = [];
		for (const item of parsed) {
			if (typeof item !== 'object' || item === null) continue;
			if (!('name' in item) || !('host' in item)) continue;
			if (typeof item.name !== 'string' || !EMOJI_NAME_REGEX.test(item.name)) continue;
			if (item.host !== null && typeof item.host !== 'string') continue;
			const normalizedHost = item.host === null ? null : normalizeHost(item.host);
			if (item.host !== null && normalizedHost == null) continue;
			result.push({
				name: item.name,
				host: normalizedHost,
			});
			if (result.length >= MAX_RECENT_GLOBAL_EMOJIS) break;
		}
		return result;
	} catch {
		return [];
	}
}

export function saveRecentGlobalEmoji(emoji: GlobalEmoji): GlobalEmoji[] {
	return saveRecentGlobalEmojis([emoji]);
}

export function saveRecentGlobalEmojis(emojis: GlobalEmoji[]): GlobalEmoji[] {
	if (emojis.length === 0) return loadRecentGlobalEmojis();

	const normalizedList: GlobalEmoji[] = [];
	const seen = new Set<string>();
	for (const emoji of emojis) {
		const normalized: GlobalEmoji = {
			name: emoji.name,
			host: emoji.host != null ? normalizeHost(emoji.host) : null,
		};
		const code = formatGlobalEmojiCode(normalized);
		if (seen.has(code)) continue;
		seen.add(code);
		normalizedList.push(normalized);
	}

	const current = loadRecentGlobalEmojis();
	const next = [
		...normalizedList,
		...current.filter(item => !seen.has(formatGlobalEmojiCode(item))),
	].slice(0, MAX_RECENT_GLOBAL_EMOJIS);

	try {
		window.localStorage.setItem(GLOBAL_EMOJI_RECENT_STORAGE_KEY, JSON.stringify(next));
	} catch {
		// ignore storage errors
	}

	return next;
}
