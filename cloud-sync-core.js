/* Safe local-record allowlist for owner-scoped MedPath cloud snapshots. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MedPathCloudSyncCore=api;})(typeof window!=='undefined'?window:globalThis,function(){
const EXCLUDED=/(?:auth-session|access-token|refresh-token|supabase\.auth|network-config|cloud-revision|cloudSyncPending|cloudSyncConflict|autorecovery|gb-revision|admin-pin|pin-hash|password|secret|service-role)/i;
function shouldSyncRecordKey(key){const value=String(key||'');if(!value||EXCLUDED.test(value))return false;return /^(medpath|cbt-|hub-)/i.test(value)||/^(bio|chm107|gst111|gst113|phy)-seen$/i.test(value);}
function shouldRetryPendingSync(state={}){return state.online===true&&state.autoSync===true&&state.pending===true&&state.conflict!==true&&state.authenticated===true;}
return {shouldSyncRecordKey,isExcludedRecordKey:key=>EXCLUDED.test(String(key||'')),shouldRetryPendingSync};
});
