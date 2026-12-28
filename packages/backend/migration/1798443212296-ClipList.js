/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class ClipList1798443212296 {
	name = 'ClipList1798443212296';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "clip_list" ("id" character varying(32) NOT NULL, "userId" character varying(32) NOT NULL, "name" character varying(128) NOT NULL, "isPublic" boolean NOT NULL DEFAULT false, "description" character varying(2048), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_clip_list" PRIMARY KEY ("id"))`);
		await queryRunner.query(`CREATE INDEX "IDX_clip_list_userId" ON "clip_list" ("userId")`);
		await queryRunner.query(`ALTER TABLE "clip_list" ADD CONSTRAINT "FK_clip_list_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`CREATE TABLE "clip_list_item" ("id" character varying(32) NOT NULL, "listId" character varying(32) NOT NULL, "clipId" character varying(32) NOT NULL, "position" integer NOT NULL DEFAULT 0, CONSTRAINT "PK_clip_list_item" PRIMARY KEY ("id"))`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_clip_list_item_list_clip" ON "clip_list_item" ("listId", "clipId")`);
		await queryRunner.query(`CREATE INDEX "IDX_clip_list_item_listId" ON "clip_list_item" ("listId")`);
		await queryRunner.query(`CREATE INDEX "IDX_clip_list_item_clipId" ON "clip_list_item" ("clipId")`);
		await queryRunner.query(`ALTER TABLE "clip_list_item" ADD CONSTRAINT "FK_clip_list_item_list" FOREIGN KEY ("listId") REFERENCES "clip_list"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "clip_list_item" ADD CONSTRAINT "FK_clip_list_item_clip" FOREIGN KEY ("clipId") REFERENCES "clip"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "clip_list_item" DROP CONSTRAINT "FK_clip_list_item_clip"`);
		await queryRunner.query(`ALTER TABLE "clip_list_item" DROP CONSTRAINT "FK_clip_list_item_list"`);
		await queryRunner.query(`DROP TABLE "clip_list_item"`);
		await queryRunner.query(`ALTER TABLE "clip_list" DROP CONSTRAINT "FK_clip_list_user"`);
		await queryRunner.query(`DROP TABLE "clip_list"`);
	}
}
