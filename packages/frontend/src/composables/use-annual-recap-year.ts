/*
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';

const MAX_TIMEOUT = 0x7fffffff;

export function useAnnualRecapYear(isVisible: () => boolean) {
	const year = ref<number | null>(null);
	watch(isVisible, (visible, _, onCleanup) => {
		year.value = null;
		if (!visible) return;
		const controller = new AbortController();
		let timer: number;
		const scheduleExpiry = (ms: number) => {
			if (ms <= MAX_TIMEOUT) {
				timer = window.setTimeout(() => { year.value = null; }, ms);
			} else {
				timer = window.setTimeout(() => { scheduleExpiry(ms - MAX_TIMEOUT); }, MAX_TIMEOUT);
			}
		};
		onCleanup(() => {
			controller.abort();
			window.clearTimeout(timer);
		});
		misskeyApi('i/annual-recap', { statusOnly: true }, undefined, controller.signal).then(({ available, asOf }) => {
			if (controller.signal.aborted || available !== true) return;
			const now = new Date(asOf);
			const month = now.getUTCMonth();
			const isJanuary = month === 0;
			const isDecember = month === 11 && now.getUTCDate() >= 10;
			if (!isJanuary && !isDecember) return;
			const expiresAt = isJanuary
				? Date.UTC(now.getUTCFullYear(), 1, 1)
				: Date.UTC(now.getUTCFullYear() + 1, 0, 1);
			const remaining = expiresAt - now.getTime();
			if (!Number.isFinite(remaining) || remaining <= 0) return;
			year.value = isJanuary ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
			scheduleExpiry(remaining);
		}).catch(() => {});
	}, { flush: 'sync', immediate: true });
	return year;
}
