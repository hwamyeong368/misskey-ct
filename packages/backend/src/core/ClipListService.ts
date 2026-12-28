/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { LessThan } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { ClipListsRepository, ClipListItemsRepository, ClipsRepository, MiClipList } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import type { MiLocalUser } from '@/models/User.js';

@Injectable()
export class ClipListService {
	public static NoSuchClipListError = class extends Error {};
	public static NoSuchClipError = class extends Error {};
	public static TooManyClipListsError = class extends Error {};
	public static TooManyItemsError = class extends Error {};
	public static AlreadyAddedError = class extends Error {};

	private static readonly MAX_LISTS = 100;
	private static readonly MAX_ITEMS = 200;

	constructor(
		@Inject(DI.clipListsRepository)
		private clipListsRepository: ClipListsRepository,

		@Inject(DI.clipListItemsRepository)
		private clipListItemsRepository: ClipListItemsRepository,

		@Inject(DI.clipsRepository)
		private clipsRepository: ClipsRepository,

		private idService: IdService,
	) {}

	public async create(me: MiLocalUser, name: string, description: string | null, isPublic: boolean): Promise<MiClipList> {
		const count = await this.clipListsRepository.countBy({ userId: me.id });
		if (count >= ClipListService.MAX_LISTS) throw new ClipListService.TooManyClipListsError();

		return await this.clipListsRepository.insertOne({
			id: this.idService.gen(),
			userId: me.id,
			name,
			description,
			isPublic,
			createdAt: new Date(),
		});
	}

	public async update(me: MiLocalUser, listId: MiClipList['id'], name?: string, description?: string | null, isPublic?: boolean): Promise<void> {
		const list = await this.clipListsRepository.findOneBy({ id: listId, userId: me.id });
		if (list == null) throw new ClipListService.NoSuchClipListError();

		await this.clipListsRepository.update(list.id, {
			name: name ?? list.name,
			description: description === undefined ? list.description : description,
			isPublic: isPublic ?? list.isPublic,
		});
	}

	public async delete(me: MiLocalUser, listId: MiClipList['id']): Promise<void> {
		const list = await this.clipListsRepository.findOneBy({ id: listId, userId: me.id });
		if (list == null) throw new ClipListService.NoSuchClipListError();
		await this.clipListsRepository.delete(list.id);
	}

	public async addClip(me: MiLocalUser, listId: MiClipList['id'], clipId: string): Promise<void> {
		const list = await this.clipListsRepository.findOneBy({ id: listId, userId: me.id });
		if (list == null) throw new ClipListService.NoSuchClipListError();

		const clip = await this.clipsRepository.findOneBy({ id: clipId });
		if (clip == null || (!clip.isPublic && clip.userId !== me.id)) throw new ClipListService.NoSuchClipError();

		const count = await this.clipListItemsRepository.countBy({ listId: list.id });
		if (count >= ClipListService.MAX_ITEMS) throw new ClipListService.TooManyItemsError();

		const exists = await this.clipListItemsRepository.existsBy({ listId: list.id, clipId: clip.id });
		if (exists) throw new ClipListService.AlreadyAddedError();

		await this.clipListItemsRepository.insertOne({
			id: this.idService.gen(),
			listId: list.id,
			clipId: clip.id,
			position: count,
		});
	}

	public async removeClip(me: MiLocalUser, listId: MiClipList['id'], clipId: string): Promise<void> {
		const list = await this.clipListsRepository.findOneBy({ id: listId, userId: me.id });
		if (list == null) throw new ClipListService.NoSuchClipListError();
		await this.clipListItemsRepository.delete({ listId: list.id, clipId });
	}

	public async reorder(me: MiLocalUser, listId: MiClipList['id'], clipIds: string[]): Promise<void> {
		const list = await this.clipListsRepository.findOneBy({ id: listId, userId: me.id });
		if (list == null) throw new ClipListService.NoSuchClipListError();

		for (const [position, clipId] of clipIds.entries()) {
			await this.clipListItemsRepository.update({ listId: list.id, clipId }, { position });
		}
	}

	public async list(me: MiLocalUser, limit: number, untilId?: string): Promise<MiClipList[]> {
		return await this.clipListsRepository.find({
			where: {
				userId: me.id,
				...(untilId ? { id: LessThan(untilId) } : {}),
			},
			order: { id: 'DESC' },
			take: limit,
		});
	}

	public async show(listId: MiClipList['id'], me: MiLocalUser | null): Promise<MiClipList> {
		const list = await this.clipListsRepository.findOneBy({ id: listId });
		if (list == null || (!list.isPublic && (me == null || list.userId !== me.id))) {
			throw new ClipListService.NoSuchClipListError();
		}
		return list;
	}
}
