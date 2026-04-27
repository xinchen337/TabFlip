export function mruPush(mruList, tabId) {
  const next = mruList.filter((id) => id !== tabId);
  next.unshift(tabId);
  return next;
}

export function mruRemove(mruList, tabId) {
  return mruList.filter((id) => id !== tabId);
}

export function mruClampToExistingTabs(mruList, existingTabIdSet) {
  return mruList.filter((id) => existingTabIdSet.has(id));
}
