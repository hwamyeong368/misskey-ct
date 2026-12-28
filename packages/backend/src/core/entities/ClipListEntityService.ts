/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { ClipListItemsRepository, ClipsRepository, MiClipList } from '@/models/_.js';
import { ClipEntityService } from '@/core/entities/ClipEntityService.js';
import type { MiLocalUser } from '@/models/User.js';

@Injectable()
export class ClipListEntityService {
	constructor(
		@Inject(DI.clipListItemsRepository)
		private clipListItemsRepository: ClipListItemsRepository,

		@Inject(DI.clipsRepository)
		private clipsRepository: ClipsRepository,

		private clipEntityService: ClipEntityService,
	) {}

	public packSummary(list: MiClipList) {
		return {
			id: list.id,
			userId: list.userId,
			name: list.name,
			description: list.description,
			isPublic: list.isPublic,
			createdAt: list.createdAt.toISOString(),
		};
	}

	public async pack(list: MiClipList, me: MiLocalUser | null) {
		const items = await this.clipListItemsRepository.find({
			where: { listId: list.id },
			order: { position: 'ASC', id: 'ASC' },
		});

		const clips = items.length > 0
			? await this.clipsRepository.findBy({ id: In(items.map(item => item.clipId)) })
			: [];
		const clipMap = new Map(clips.map(clip => [clip.id, clip]));

		const packedItems = [];
		for (const item of items) {
			const clip = clipMap.get(item.clipId);
			if (clip == null) continue;
			if (!clip.isPublic && (me == null || clip.userId !== me.id)) continue;
			packedItems.push(await this.clipEntityService.pack(clip, me));
		}

		return {
			...this.packSummary(list),
			items: packedItems,
		};
	}
}
