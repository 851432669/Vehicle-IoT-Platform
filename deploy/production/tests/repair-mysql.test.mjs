import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import test from "node:test";

const migration = new URL("../../../Web/G-BOS%202.0/backend/src/main/resources/db/migration/V025__repair_work_orders.sql", import.meta.url);
const password = "gbos-repair-fixture";
const tables = ["gb2_repair_work_order", "gb2_repair_work_log", "gb2_repair_vehicle_access", "sys_menu"];
const query = `
  SELECT status,COUNT(*) FROM gb2_repair_work_order GROUP BY status ORDER BY status;
  SELECT action,COUNT(*) FROM gb2_repair_work_log GROUP BY action ORDER BY action;
  SELECT user_id,vehicle_id FROM gb2_repair_vehicle_access ORDER BY user_id;
  SELECT COUNT(*) FROM sys_menu WHERE perms LIKE 'gbos2:workorder:%';
`;

test("MySQL 8.4 enforces the active-order key and restores orders, audit and vehicle grants", {
  skip: process.env.GITHUB_ACTIONS !== "true",
  timeout: 230_000,
}, async () => {
  const name = "gbos-repair-ci-" + randomUUID().slice(0, 12);
  const docker = (args, input, duration = 15_000) => spawnSync("docker", args, {
    encoding: "utf8", input, timeout: duration, maxBuffer: 1024 * 1024,
  });
  const verify = (result, step) => {
    assert.equal(result.status, 0, step + ": " + (result.error?.message || result.stderr || ""));
    return result.stdout;
  };
  const execute = (sql, db = "") => docker(["exec", "-i", "-e", `MYSQL_PWD=${password}`, name,
    "mysql", "--protocol=tcp", "--host=127.0.0.1", "-uroot", "--batch", "--skip-column-names",
    "--default-character-set=utf8mb4", ...(db ? [db] : [])], sql);
  try {
    verify(docker(["run", "--detach", "--rm", "--network", "none", "--name", name,
      "-e", `MYSQL_ROOT_PASSWORD=${password}`, "-e", "MYSQL_ROOT_HOST=127.0.0.1", "mysql:8.4"], undefined, 95_000), "start isolated MySQL");
    let ready = false;
    for (let attempts = 0; attempts < 60; attempts++) {
      if (execute("SELECT 1;").status === 0) { ready = true; break; }
      await setTimeout(1000);
    }
    assert(ready, "MySQL never accepted fixture queries");

    verify(execute("CREATE DATABASE repair_source CHARACTER SET utf8mb4; CREATE DATABASE repair_restore CHARACTER SET utf8mb4;"),
      "create isolated source and restore databases");
    verify(execute(`
      CREATE TABLE sys_menu(menu_id BIGINT PRIMARY KEY,menu_name VARCHAR(50),parent_id BIGINT,
        order_num INT,path VARCHAR(60),menu_type CHAR(1),visible CHAR(1),status CHAR(1),perms VARCHAR(100),icon VARCHAR(20));
    `, "repair_source"), "create fixture permission directory");
    verify(execute(await readFile(migration, "utf8"), "repair_source"), "apply production work-order migration");
    const put = (id, alarm, status, marker, code = "DTC-1") => `
      INSERT INTO gb2_repair_work_order(id,tenant_id,dept_id,alarm_id,vehicle_id,fault_code,simulated,
        subsystem,alarm_at,repeat_count,evidence_count,assignee_id,opened_by,status,active_marker,opened_at)
      VALUES('${id}','a',10,'${alarm}','vehicle-a','${code}',0,'vehicleControlUnit',CURRENT_TIMESTAMP(3),2,2,22,11,
        '${status}',${marker},CURRENT_TIMESTAMP(3));`;
    verify(execute(put("order-closed", "alarm-1", "CLOSED", "NULL") +
      put("order-active", "alarm-2", "DISPATCHED", "1") + `
        INSERT INTO gb2_repair_work_log VALUES
          ('order-closed',0,11,'DISPATCHED','fixture',CURRENT_TIMESTAMP(3)),
          ('order-closed',1,22,'REPAIR_RECORDED','fixture',CURRENT_TIMESTAMP(3)),
          ('order-closed',2,33,'CLOSED','fixture',CURRENT_TIMESTAMP(3));
        INSERT INTO gb2_repair_vehicle_access(tenant_id,dept_id,user_id,vehicle_id,granted_by)
          VALUES('a',10,33,'vehicle-a',1);
      `, "repair_source"), "persist fixture history and scope");
    const duplicate = execute(put("order-duplicate", "alarm-3", "DISPATCHED", "1"), "repair_source");
    assert.notEqual(duplicate.status, 0);
    assert.match(duplicate.stderr, /1062.*uk_repair_active/);

    const before = verify(execute(query, "repair_source"), "read source verification snapshot");
    assert.match(before, /CLOSED\s+1[\s\S]*DISPATCHED\s+1/);
    const start = performance.now();
    const dump = verify(docker(["exec", "-e", `MYSQL_PWD=${password}`, name,
      "mysqldump", "--protocol=tcp", "--host=127.0.0.1", "-uroot", "--single-transaction",
      "--no-tablespaces", "--set-gtid-purged=OFF", "repair_source", ...tables]), "dump source");
    const dumpMs = Math.round(performance.now() - start);
    const restoreStart = performance.now();
    verify(execute(dump, "repair_restore"), "restore into empty database");
    assert.equal(verify(execute(query, "repair_restore"), "verify restored snapshot"), before);
    console.log(`repair-mysql fixture: dump=${dumpMs}ms, restore+verify=${Math.round(performance.now() - restoreStart)}ms, dumpBytes=${Buffer.byteLength(dump)}`);
  } finally {
    docker(["rm", "--force", name], undefined, 20_000);
  }
});
