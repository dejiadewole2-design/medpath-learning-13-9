import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);const {shouldSyncRecordKey,isExcludedRecordKey,shouldRetryPendingSync}=require('../cloud-sync-core.js');

test('includes CBT attempts and programme question banks in cloud snapshots',()=>{for(const key of ['medpath.cbt-active.v1:medicine-surgery:100 Level','medpath.cbt-attempts.v1:nursing:300 Level','medpath.question-bank.v1:pharmacy:200 Level','medpath.theory-bank.v1:medical-laboratory-science:400 Level'])assert.equal(shouldSyncRecordKey(key),true,key);});
test('excludes authentication tokens, secrets, recovery snapshots and internal sync markers',()=>{for(const key of ['medpath.auth-session.v1','medpath.access-token','medpath.refresh-token','medpath.supabase.auth','medpath.admin-pin','medpath.service-role-secret','medpath.cloudSyncPending','medpath.cloudSyncConflict','medpath.autorecovery:medicine-surgery:100 Level','medpath.cloud-revision:user']){assert.equal(shouldSyncRecordKey(key),false,key);assert.equal(isExcludedRecordKey(key),true,key);}});
test('does not upload unrelated local storage keys',()=>{assert.equal(shouldSyncRecordKey('some-other-app-token'),false);assert.equal(shouldSyncRecordKey('temporary-cache'),false);assert.equal(shouldSyncRecordKey('gst111-seen'),true);});

test('retries queued cloud sync only when online, authenticated, enabled and conflict-free',()=>{const base={online:true,autoSync:true,pending:true,conflict:false,authenticated:true};assert.equal(shouldRetryPendingSync(base),true);for(const key of ['online','autoSync','pending','authenticated'])assert.equal(shouldRetryPendingSync({...base,[key]:false}),false,key);assert.equal(shouldRetryPendingSync({...base,conflict:true}),false);});
