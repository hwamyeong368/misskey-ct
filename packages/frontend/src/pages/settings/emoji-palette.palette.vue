<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkFolder :defaultOpen="true">
	<template #icon><i class="ti ti-palette"></i></template>
	<template #label>{{ palette.name === '' ? '(' + i18n.ts.noName + ')' : palette.name }}</template>
	<template #footer>
		<div class="_buttons">
			<MkButton @click="rename"><i class="ti ti-pencil"></i> {{ i18n.ts.rename }}</MkButton>
			<MkButton @click="copy"><i class="ti ti-copy"></i> {{ i18n.ts.copy }}</MkButton>
			<MkButton danger @click="paste"><i class="ti ti-clipboard"></i> {{ i18n.ts.paste }}</MkButton>
			<MkButton danger iconOnly style="margin-left: auto;" @click="del"><i class="ti ti-trash"></i></MkButton>
		</div>
	</template>

	<div>
		<div v-panel style="border-radius: 6px;">
			<MkDraggable
				:modelValue="emojis.map(emoji => ({ id: emoji, emoji }))"
				direction="horizontal"
				:class="$style.emojis"
				group="emojiPalettes"
				@update:modelValue="v => emojis = v.map(x => x.emoji)"
			>
				<template #default="{ item }">
					<button class="_button" :class="$style.emojisItem" @click="remove(item.emoji, $event)">
						<!-- pointer-eventsをnoneにしておかないとiOSなどでドラッグしたときに画像の方に判定が持ってかれる -->
						<MkCustomEmoji v-if="item.emoji[0] === ':'" style="pointer-events: none;" :name="item.emoji" :normal="true" :fallbackToImage="true"/>
						<MkEmoji v-else style="pointer-events: none;" :emoji="item.emoji" :normal="true"/>
					</button>
				</template>
				<template #footer>
					<button class="_button" :class="$style.emojisAdd" @click="pick">
						<i class="ti ti-plus"></i>
					</button>
				</template>
			</MkDraggable>
		</div>
		<div :class="$style.editorCaption">{{ i18n.ts.reactionSettingDescription2 }}</div>

		<div :class="$style.categoriesSection">
			<div :class="$style.categoriesHeader">
				<span :class="$style.categoriesTitle">{{ i18n.ts._emojiPalette.categories }}</span>
				<MkButton small @click="addCategory"><i class="ti ti-plus"></i> {{ i18n.ts._emojiPalette.addCategory }}</MkButton>
			</div>

			<div v-if="categories.length > 0" class="_gaps_s">
				<div v-for="category in categories" :key="category.id" :class="$style.categoryBlock">
					<div :class="$style.categoryHeader">
						<span :class="$style.categoryName">{{ category.name }}</span>
						<button
							class="_button"
							:class="$style.categoryMenuButton"
							:aria-label="i18n.ts.menu"
							@click="openCategoryMenu(category, $event)"
						>
							<i class="ti ti-dots"></i>
						</button>
					</div>
					<div v-panel style="border-radius: 6px;">
						<MkDraggable
							v-if="category.emojis.length > 0"
							:modelValue="category.emojis.map(emoji => ({ id: emoji, emoji }))"
							direction="horizontal"
							:class="$style.emojis"
							:group="`emojiPaletteCategory:${palette.id}:${category.id}`"
							strictGroup
							confineItems
							@update:modelValue="v => updateCategoryEmojis(category.id, v.map(x => x.emoji))"
						>
							<template #default="{ item }">
								<button class="_button" :class="$style.emojisItem" @click="removeFromCategory(category.id, item.emoji, $event)">
									<!-- pointer-eventsをnoneにしておかないとiOSなどでドラッグしたときに画像の方に判定が持ってかれる -->
									<MkCustomEmoji v-if="item.emoji[0] === ':'" style="pointer-events: none;" :name="item.emoji" :normal="true" :fallbackToImage="true"/>
									<MkEmoji v-else style="pointer-events: none;" :emoji="item.emoji" :normal="true"/>
								</button>
							</template>
							<template #footer>
								<button class="_button" :class="$style.emojisAdd" :aria-label="i18n.ts.add" @click="pickForCategory(category.id, $event)">
									<i class="ti ti-plus"></i>
								</button>
							</template>
						</MkDraggable>
						<div v-else :class="[$style.emojis, $style.emptyCategory]">
							<span :class="$style.emptyCategoryText">{{ i18n.ts._emojiPalette.noEmojisInCategory }}</span>
							<button class="_button" :class="$style.emojisAdd" :aria-label="i18n.ts.add" @click="pickForCategory(category.id, $event)">
								<i class="ti ti-plus"></i>
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</MkFolder>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue';
import type { EmojiPalette, EmojiPaletteCategory } from '@/preferences/def.js';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { deepClone } from '@/utility/clone.js';
import { genId } from '@/utility/id.js';
import { mfmPlain } from '@/utility/mfm-plain.js';
import MkCustomEmoji from '@/components/global/MkCustomEmoji.vue';
import MkEmoji from '@/components/global/MkEmoji.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkDraggable from '@/components/MkDraggable.vue';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { formatGlobalEmojiCode, parseGlobalEmojiList } from '@/utility/global-emoji.js';

const props = defineProps<{
	palette: EmojiPalette;
}>();

const emit = defineEmits<{
	(ev: 'updateEmojis', emojis: string[]): void,
	(ev: 'updateCategories', categories: EmojiPaletteCategory[]): void,
	(ev: 'updateName', name: string): void,
	(ev: 'del'): void,
}>();

const emojis = ref<string[]>(deepClone(props.palette.emojis));
const categories = ref<EmojiPaletteCategory[]>(deepClone(props.palette.categories ?? []));

watch(emojis, () => {
	emit('updateEmojis', emojis.value);
}, { deep: true });

watch(categories, () => {
	emit('updateCategories', deepClone(categories.value));
}, { deep: true });

function remove(reaction: string, ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts.remove,
		action: () => {
			emojis.value = emojis.value.filter(x => x !== reaction);
		},
	}], getHTMLElement(ev));
}

function pick(ev: PointerEvent) {
	os.pickEmoji(getHTMLElement(ev), {
		showPinned: false,
	}).then(it => {
		const emoji = it;
		if (!emojis.value.includes(emoji)) {
			emojis.value.push(emoji);
		}
	});
}

function getHTMLElement(ev: PointerEvent): HTMLElement {
	const target = ev.currentTarget ?? ev.target;
	return target as HTMLElement;
}

function rename() {
	os.inputText({
		title: i18n.ts.rename,
		default: props.palette.name,
	}).then(({ canceled, result: name }) => {
		if (canceled) return;
		if (name != null) {
			emit('updateName', name);
		}
	});
}

function copy() {
	copyToClipboard(emojis.value.join(' '));
}

function appendParsedEmojis(target: string[], input: string): { added: number; ignored: number } {
	const { emojis: parsedEmojis, invalid } = parseGlobalEmojiList(input);
	const existing = new Set(target);
	let added = 0;
	let ignored = invalid.length;

	for (const item of parsedEmojis) {
		const code = formatGlobalEmojiCode(item);
		if (existing.has(code)) {
			ignored++;
			continue;
		}
		existing.add(code);
		target.push(code);
		added++;
	}

	return { added, ignored };
}

async function paste() {
	let text: string;
	try {
		text = await navigator.clipboard.readText();
	} catch {
		return;
	}
	if (text.trim() === '') return;

	const { added, ignored } = appendParsedEmojis(emojis.value, text);
	await os.alert({
		type: added > 0 ? 'success' : 'warning',
		text: i18n.tsx._globalEmojiPicker.bulkResult({ added, ignored }),
	});
}

function del(ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts.delete,
		action: () => {
			emit('del');
		},
	}], ev.currentTarget ?? ev.target);
}

async function addCategory() {
	const { canceled, result: name } = await os.inputText({
		title: i18n.ts._emojiPalette.categoryName,
		minLength: 1,
	});
	if (canceled) return;
	const trimmed = name.trim();
	if (trimmed === '') return;
	categories.value.push({
		id: genId(),
		name: trimmed,
		emojis: [],
	});
}

function updateCategoryEmojis(categoryId: string, nextEmojis: string[]) {
	const target = categories.value.find(c => c.id === categoryId);
	if (target) {
		target.emojis = nextEmojis;
	}
}

function removeFromCategory(categoryId: string, emoji: string, ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts.remove,
		action: () => {
			const target = categories.value.find(c => c.id === categoryId);
			if (target) {
				target.emojis = target.emojis.filter(x => x !== emoji);
			}
		},
	}], getHTMLElement(ev));
}

function pickForCategory(categoryId: string, ev: PointerEvent) {
	os.pickEmoji(getHTMLElement(ev), {
		showPinned: false,
	}).then(emoji => {
		const target = categories.value.find(c => c.id === categoryId);
		if (target && !target.emojis.includes(emoji)) {
			target.emojis.push(emoji);
		}
	});
}

function openCategoryMenu(category: EmojiPaletteCategory, ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts._emojiPalette.pasteBulk,
		icon: 'ti ti-clipboard',
		action: () => pasteBulkForCategory(category),
	}, {
		text: i18n.ts.rename,
		icon: 'ti ti-pencil',
		action: () => renameCategory(category),
	}, {
		text: i18n.ts._emojiPalette.deleteCategory,
		icon: 'ti ti-trash',
		danger: true,
		action: () => deleteCategory(category),
	}], getHTMLElement(ev));
}

async function pasteBulkForCategory(category: EmojiPaletteCategory) {
	const { canceled, result } = await os.form(i18n.ts._emojiPalette.pasteBulk, {
		emojis: {
			type: 'string',
			multiline: true,
			required: true,
			default: '',
			label: i18n.ts._globalEmojiPicker.placeholder,
			description: i18n.ts._globalEmojiPicker.bulkHint,
		},
	});
	if (canceled || result == null) return;

	const target = categories.value.find(c => c.id === category.id);
	if (!target) return;

	const { added, ignored } = appendParsedEmojis(target.emojis, result.emojis);
	await os.alert({
		type: added > 0 ? 'success' : 'warning',
		text: i18n.tsx._globalEmojiPicker.bulkResult({ added, ignored }),
	});
}

async function renameCategory(category: EmojiPaletteCategory) {
	const { canceled, result: name } = await os.inputText({
		title: i18n.ts._emojiPalette.categoryName,
		default: category.name,
		minLength: 1,
	});
	if (canceled) return;
	const trimmed = name.trim();
	if (trimmed === '') return;
	const target = categories.value.find(c => c.id === category.id);
	if (target) {
		target.name = trimmed;
	}
}

async function deleteCategory(category: EmojiPaletteCategory) {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.tsx._emojiPalette.deleteCategoryConfirm({ x: mfmPlain(category.name) }),
	});
	if (canceled) return;
	categories.value = categories.value.filter(c => c.id !== category.id);
}
</script>

<style lang="scss" module>
.tab {
	margin: calc(var(--MI-margin) / 2) 0;
	padding: calc(var(--MI-margin) / 2) 0;
	background: var(--MI_THEME-bg);
}

.emojis {
	padding: 12px;
	font-size: 1.1em;
}

.emojisItem {
	display: inline-block;
	padding: 8px;
	cursor: move;
}

.emojisAdd {
	display: inline-block;
	padding: 8px;
}

.editorCaption {
	font-size: 0.85em;
	padding: 8px 0 0 0;
	color: color(from var(--MI_THEME-fg) srgb r g b / 0.75);
}

.categoriesSection {
	margin-top: 16px;
	padding-top: 12px;
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.categoriesHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 8px;
}

.categoriesTitle {
	font-weight: bold;
	font-size: 0.9em;
}

.categoryBlock {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.categoryHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.categoryName {
	font-size: 0.9em;
	font-weight: 500;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.categoryMenuButton {
	padding: 4px 8px;
	border-radius: 6px;
	opacity: 0.75;

	&:hover {
		opacity: 1;
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.emptyCategory {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.emptyCategoryText {
	font-size: 0.85em;
	color: color(from var(--MI_THEME-fg) srgb r g b / 0.65);
}
</style>
