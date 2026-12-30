/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { vi } from 'vitest';
import createFetchMock from 'vitest-fetch-mock';
import type { Ref } from 'vue';
import { ref } from 'vue';

const fetchMocker = createFetchMock(vi);
fetchMocker.enableMocks();

// XXX: misskey-js panics if WebSocket is not defined
vi.stubGlobal('WebSocket', class WebSocket extends EventTarget { static CLOSING = 2; });

// XXX: localStorageがない場合がある
const localStorageMock = (() => {
	const store = new Map<string, string>();
	return {
		getItem(key: string) {
			return store.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			store.set(key, value);
		},
		removeItem(key: string) {
			store.delete(key);
		},
		clear() {
			store.clear();
		},
	};
})();
vi.stubGlobal('localStorage', localStorageMock);

// 中でlocalStorageを使うので上と順番を変えてはいけない
const { default: locales } = await import('i18n');

// テスト中に実際の通信が発生しないようにする。
// 同一オリジンの locale アセットのみモック応答を返し、それ以外は例外にする。
// 個別のレスポンスが必要な場合は各テストで vi.spyOn(window, 'fetch') または fetchMock を使う
fetchMocker.mockResponse(async request => {
	const url = new URL(request.url, window.location.href);
	if (url.origin === window.location.origin && /^\/assets\/locales\/[^/]+\.json$/.test(url.pathname)) {
		return Response.json(locales['en-US']);
	}
	throw new TypeError(`Unexpected request: ${url.href}`);
});

const { updateI18n } = await import('@/i18n.js');
updateI18n(locales['en-US']);

export const preferState: Record<string, unknown> = {

	// なんかtestがうまいこと動かないのでここに書く
	autoplayEmbededPlayerOfUrlPreview: true,
	dataSaver: {
		media: false,
		avatar: false,
		urlPreview: false,
		code: false,
	},

	mutingEmojis: [],

	// bscone: MkAvatar reads these through prefer.r
	showAvatarDecorations: true,
	showRemoteAvatarDecorations: true,
	mutedAvatarDecorationUsers: [],
	mutedAvatarDecorations: [],

	// チャットのリアクションはこの2つを prefer.r から読む
	reactionsDisplaySize: 'small',
	limitWidthOfReaction: true,
};

export const preferReactive: Record<string, Ref<unknown>> = {};

for (const key in preferState) {
	if (preferState[key] !== undefined) {
		preferReactive[key] = ref(preferState[key]);
	}
}

// XXX: store somehow becomes undefined in vitest?
vi.mock('@/preferences.js', () => {
	return {
		prefer: {
			s: preferState,
			r: preferReactive,
		},
	};
});

// Add mocks for Web Audio API
const AudioNodeMock = vi.fn(() => ({
	connect: vi.fn(() => ({ connect: vi.fn() })),
	start: vi.fn(),
}));

const GainNodeMock = vi.fn(() => ({
	gain: vi.fn(),
}));

const AudioContextMock = vi.fn(() => ({
	createBufferSource: vi.fn(() => new AudioNodeMock()),
	createGain: vi.fn(() => new GainNodeMock()),
	decodeAudioData: vi.fn(),
}));

vi.stubGlobal('AudioContext', AudioContextMock);
