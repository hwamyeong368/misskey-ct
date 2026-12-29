<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" :preferType="'dialog'" :zPriority="'high'" @click="closeDialog" @esc="closeDialog" @closed="emit('closed')">
	<div class="_panel _gaps" :class="$style.root">
		<div :class="$style.header">
			<div :class="$style.titleWrap">
				<i class="ti ti-world" :class="$style.titleIcon"></i>
				<div :class="$style.title">{{ i18n.ts._globalEmojiPicker.title }}</div>
			</div>
			<button
				class="_button"
				:class="$style.closeButton"
				type="button"
				:aria-label="i18n.ts.close"
				@click="closeDialog"
			>
				<i class="ti ti-x"></i>
			</button>
		</div>

		<div class="_gaps_s">
			<MkTextarea
				v-model="inputText"
				autofocus
				:placeholder="i18n.ts._globalEmojiPicker.placeholder"
				:spellcheck="false"
				@keydown="onInputKeydown"
			>
				<template #caption>{{ i18n.ts._globalEmojiPicker.bulkHint }}</template>
			</MkTextarea>

			<div v-if="singleEmoji != null" :class="$style.preview">
				<MkCustomEmoji
					:key="singleFormattedCode ?? ''"
					:class="$style.previewEmoji"
					:name="singleEmoji.name"
					:host="singleEmoji.host"
				/>
				<span class="_monospace" :class="$style.previewCode">{{ singleFormattedCode }}</span>
			</div>
			<div v-else-if="isMultiToken && parsedList.emojis.length > 0" :class="$style.previewList">
				<div
					v-for="item in parsedList.emojis"
					:key="formatGlobalEmojiCode(item)"
					:class="$style.previewListItem"
				>
					<MkCustomEmoji
						:class="$style.previewListEmoji"
						:name="item.name"
						:host="item.host"
						:normal="true"
					/>
					<span class="_monospace" :class="$style.previewCode">{{ formatGlobalEmojiCode(item) }}</span>
				</div>
			</div>
			<div v-if="isMultiToken && parsedList.invalid.length > 0" :class="parsedList.emojis.length > 0 ? $style.warning : $style.error">
				<i class="ti ti-alert-circle"></i>
				<span>{{ i18n.tsx._globalEmojiPicker.bulkInvalid({ n: parsedList.invalid.length }) }}</span>
			</div>
			<div v-else-if="hasInput && parsedList.emojis.length === 0" :class="$style.error">
				<i class="ti ti-alert-circle"></i>
				<span>{{ i18n.ts._globalEmojiPicker.invalid }}</span>
			</div>
		</div>

		<div :class="$style.buttons">
			<MkButton inline rounded @click="closeDialog">{{ i18n.ts.cancel }}</MkButton>
			<MkButton inline primary rounded :disabled="!canSubmit" @click="submit">{{ i18n.ts._globalEmojiPicker.insert }}</MkButton>
		</div>

		<div :class="$style.recentSection">
			<div :class="$style.recentHeader">
				<i class="ti ti-clock"></i>
				<span>{{ i18n.ts._globalEmojiPicker.recent }}</span>
			</div>
			<div v-if="recentEmojis.length > 0" :class="$style.recentList">
				<button
					v-for="item in recentEmojis"
					:key="formatGlobalEmojiCode(item)"
					class="_button"
					:class="$style.recentItem"
					type="button"
					:title="formatGlobalEmojiCode(item)"
					:aria-label="formatGlobalEmojiCode(item)"
					@click="selectEmoji(item)"
				>
					<MkCustomEmoji :name="item.name" :host="item.host" :normal="true"/>
					<span :class="$style.recentItemLabel">{{ formatGlobalEmojiCode(item) }}</span>
				</button>
			</div>
			<div v-else :class="$style.recentEmpty">
				{{ i18n.ts._globalEmojiPicker.recentEmpty }}
			</div>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import {
	formatGlobalEmojiCode,
	loadRecentGlobalEmojis,
	parseGlobalEmojiList,
	saveRecentGlobalEmoji,
	saveRecentGlobalEmojis,
} from '@/utility/global-emoji.js';
import type { GlobalEmoji } from '@/utility/global-emoji.js';

const emit = defineEmits<{
	(ev: 'done', code: string): void;
	(ev: 'closed'): void;
}>();

const modal = useTemplateRef('modal');
const inputText = ref('');
const recentEmojis = ref<GlobalEmoji[]>(loadRecentGlobalEmojis());

const tokens = computed(() => inputText.value.split(/[\s,]+/).filter(token => token !== ''));
const parsedList = computed(() => parseGlobalEmojiList(inputText.value));
const hasInput = computed(() => inputText.value.trim() !== '');
const isMultiToken = computed(() => tokens.value.length > 1);
const singleEmoji = computed(() => !isMultiToken.value && parsedList.value.emojis.length === 1 ? parsedList.value.emojis[0] : null);
const singleFormattedCode = computed(() => singleEmoji.value != null ? formatGlobalEmojiCode(singleEmoji.value) : null);
const canSubmit = computed(() => parsedList.value.emojis.length > 0);

function closeDialog() {
	modal.value?.close();
}

function selectEmoji(emoji: GlobalEmoji) {
	recentEmojis.value = saveRecentGlobalEmoji(emoji);
	emit('done', formatGlobalEmojiCode(emoji));
	modal.value?.close();
}

function submit() {
	const emojis = parsedList.value.emojis;
	if (emojis.length === 0) return;
	recentEmojis.value = saveRecentGlobalEmojis(emojis);
	emit('done', emojis.map(formatGlobalEmojiCode).join(' '));
	modal.value?.close();
}

function onInputKeydown(ev: KeyboardEvent) {
	if (ev.key !== 'Enter') return;

	if (ev.ctrlKey || ev.metaKey) {
		ev.preventDefault();
		ev.stopPropagation();
		if (canSubmit.value) {
			submit();
		}
		return;
	}

	if (!ev.shiftKey && !ev.altKey && !inputText.value.includes('\n') && canSubmit.value && parsedList.value.invalid.length === 0) {
		ev.preventDefault();
		ev.stopPropagation();
		submit();
	}
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	margin: auto;
	padding: 24px;
	width: 100%;
	min-width: 300px;
	max-width: 440px;
	box-sizing: border-box;
	border-radius: 16px;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.titleWrap {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.titleIcon {
	font-size: 18px;
	color: var(--MI_THEME-accent);
}

.title {
	font-weight: bold;
	font-size: 1.05em;
}

.closeButton {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 32px;
	height: 32px;
	border-radius: 8px;
	color: var(--MI_THEME-fg);
	opacity: 0.7;

	&:hover {
		opacity: 1;
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.preview {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 12px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-buttonBg);
	min-height: 48px;
	box-sizing: border-box;
}

.previewEmoji {
	flex-shrink: 0;
	height: 32px;
}

.previewList {
	display: flex;
	flex-direction: column;
	gap: 6px;
	max-height: 160px;
	overflow-y: auto;
	padding: 8px 10px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-buttonBg);
	box-sizing: border-box;
}

.previewListItem {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.previewListEmoji {
	flex-shrink: 0;
}

.previewCode {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 0.9em;
	opacity: 0.85;
}

.warning {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 0.85em;
	color: var(--MI_THEME-warn);
}

.error {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 0.85em;
	color: var(--MI_THEME-error);
}

.buttons {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	justify-content: flex-end;
}

.recentSection {
	padding-top: 12px;
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.recentHeader {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 8px;
	font-size: 0.85em;
	opacity: 0.75;
}

.recentList {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	max-height: 160px;
	overflow-y: auto;
}

.recentItem {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: 100%;
	padding: 4px 8px;
	border-radius: 6px;
	background: var(--MI_THEME-buttonBg);
	font-size: 0.85em;
	transition: background 0.1s ease;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.recentItemLabel {
	max-width: 160px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.recentEmpty {
	font-size: 0.85em;
	opacity: 0.65;
}
</style>
