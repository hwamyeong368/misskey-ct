/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class VoiceCallPreferRelay1796022534084 {
	name = 'VoiceCallPreferRelay1796022534084';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "voiceCallPreferRelay" boolean`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "voiceCallPreferRelay"`);
	}
}
