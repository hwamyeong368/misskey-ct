/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PrimaryColumn, Entity, Index, JoinColumn, Column, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiClip } from './Clip.js';
import { MiClipList } from './ClipList.js';

@Entity('clip_list_item')
@Index(['listId', 'clipId'], { unique: true })
export class MiClipListItem {
	@PrimaryColumn(id())
	public id: string;

	@Index()
	@Column({
		...id(),
		comment: 'The list ID.',
	})
	public listId: MiClipList['id'];

	@ManyToOne(() => MiClipList, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public list: MiClipList | null;

	@Index()
	@Column({
		...id(),
		comment: 'The clip ID.',
	})
	public clipId: MiClip['id'];

	@ManyToOne(() => MiClip, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public clip: MiClip | null;

	@Column('integer', {
		default: 0,
	})
	public position: number;
}
