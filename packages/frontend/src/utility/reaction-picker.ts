/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';
import { shallowRef, ref, watch } from 'vue';
import MkEmojiPickerDialog from '@/components/MkEmojiPickerDialog.vue';
import { popup } from '@/os.js';
import { prefer } from '@/preferences.js';

class ReactionPicker {
	private reactionsRef = ref<string[]>([]);
	private groupsRef = ref<{ name: string; emojis: string[] }[]>([]);
	private anchorElement = shallowRef<HTMLElement | null>(null);
	private targetNote = shallowRef<Misskey.entities.Note | null>(null);
	private showing = ref(false);
	private registered = false;
	private onChosen?: (reaction: string) => void;
	private onClosed?: () => void;

	public init() {
		watch([prefer.r.emojiPaletteForReaction, prefer.r.emojiPalettes], ([newId, newPalettes]) => {
			const palette = newId == null ? newPalettes[0] : newPalettes.find(p => p.id === newId);
			this.reactionsRef.value = palette?.emojis ?? [];
			this.groupsRef.value = (palette?.categories ?? [])
				.filter(c => c.emojis.length > 0)
				.map(c => ({ name: c.name, emojis: c.emojis }));
		}, {
			immediate: true,
		});
	}

	public show(
		anchorElement: HTMLElement | null,
		targetNote: Misskey.entities.Note | null,
		onChosen?: (reaction: string) => void,
		onClosed?: () => void,
	) {
		const onPreviousClosed = this.onClosed;
		this.anchorElement.value = anchorElement;
		this.targetNote.value = targetNote;
		this.onChosen = onChosen;
		this.onClosed = onClosed;
		this.showing.value = true;

		if (!this.registered) {
			this.registerPopup();
			this.registered = true;
		}

		// 閉じるアニメーション中に開き直すと、前回の closed が発火しないことがある
		onPreviousClosed?.();
	}

	private registerPopup() {
		// defineAsyncComponentはiOS等でユーザーアクティベーションが失われてfocusが効かなくなるため使用不可
		popup(MkEmojiPickerDialog, {
			anchorElement: this.anchorElement,
			pinnedEmojis: this.reactionsRef,
			pinnedEmojiGroups: this.groupsRef,
			asReactionPicker: true,
			targetNote: this.targetNote,
			manualShowing: this.showing,
		}, {
			done: reaction => {
				if (this.showing.value) this.onChosen?.(reaction);
			},
			close: () => {
				this.showing.value = false;
				this.onChosen = undefined;
			},
			closed: () => {
				if (this.showing.value) return;
				const callback = this.onClosed;
				this.onClosed = undefined;
				this.anchorElement.value = null;
				callback?.();
			},
		});
	}
}

export const reactionPicker = new ReactionPicker();
