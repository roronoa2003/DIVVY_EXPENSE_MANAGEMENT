'use strict';
const $ = (selector) => document.querySelector(selector);
const state = { users: [], groups: [], user: null, group: null, detail: null, request: 0 };
const icons = { Groceries: '▧', Dining: '☕', Utilities: '↯', Travel: '↗', Supplies: '▤', Other: '·' };
const money = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value || 0));
const initials = (name) => name.split(' ').map(part => part[0]).slice(0, 2).join('');
const shortDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, String(value)); } catch { /* The demo also works without persistence. */ } };

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
function notice(message, kind = 'error') {
  const node = $(`#${kind}`);
  node.textContent = message;
  node.hidden = !message;
}
const selectedPeriod = () => $('#period-mode').value === 'all' ? 'all' : $('#month').value;
function renderGroups() {
  $('#group-count').textContent = state.groups.length;
  $('#groups').replaceChildren();
  for (const group of state.groups) {
    const button = document.createElement('button');
    button.className = `group-button${group.id === state.group?.id ? ' active' : ''}`;
    button.setAttribute('aria-current', group.id === state.group?.id ? 'true' : 'false');
    button.innerHTML = `<span class="group-symbol" aria-hidden="true">${({ roommates: '⌂', friends: '✳', family: '♡', travel: '↗', project: '▤' })[group.type] || '◌'}</span><span class="group-copy"><strong>${escapeHTML(group.name)}</strong><small>${group.members} members</small></span>`;
    button.addEventListener('click', () => loadGroup(group));
    $('#groups').append(button);
  }
  if (!state.groups.length) $('#groups').textContent = 'No memberships yet.';
}
async function loadUser() {
  const request = ++state.request;
  state.user = state.users.find(user => user.id === Number($('#user-select').value));
  state.group = null;
  state.detail = null;
  state.groups = [];
  $('#expense-dialog').close();
  $('#payment-dialog').close();
  $('#group-dialog').close();
  store('divvy.demo.user', state.user.id);
  notice(''); notice('', 'success');
  $('#workspace').hidden = true;
  $('#empty').hidden = true;
  $('#groups').textContent = 'Loading groups…';
  $('#group-count').textContent = '…';
  try {
    const result = await api(`/groups?user_id=${state.user.id}`);
    if (request !== state.request) return;
    state.groups = result.groups;
    const previous = Number(stored(`divvy.demo.group.${state.user.id}`));
    const group = state.groups.find(g => g.id === previous) || state.groups[0];
    renderGroups();
    if (group) await loadGroup(group);
    else $('#empty').hidden = false;
  } catch (error) {
    if (request === state.request) { $('#groups').textContent = 'Groups could not be loaded.'; notice(error.message); }
  }
}
async function loadGroup(group) {
  if (!group || !selectedPeriod()) return;
  const request = ++state.request;
  state.group = group;
  state.detail = null;
  store(`divvy.demo.group.${state.user.id}`, group.id);
  renderGroups();
  $('#workspace').hidden = false;
  $('#empty').hidden = true;
  $('#workspace').setAttribute('aria-busy', 'true');
  $('.stats').classList.add('loading');
  $('.content-card').classList.add('loading');
  $('#add-expense').disabled = true;
  $('#record-payment').disabled = true;
  $('#group-title').textContent = group.name;
  $('#group-subtitle').textContent = `${group.members} members · Shared expenses, made simple.`;
  notice('');
  try {
    const detail = await api(`/groups/${group.id}?user_id=${state.user.id}&month=${selectedPeriod()}`);
    if (request !== state.request) return;
    state.detail = detail;
    $('#total').textContent = money(detail.summary.total);
    $('#share').textContent = money(detail.summary.your_share);
    $('#expense-count').textContent = `${detail.summary.count} expense${detail.summary.count === 1 ? '' : 's'} ${selectedPeriod() === 'all' ? 'across all dates' : 'in the selected month'}`;
    $('#tab-count').textContent = detail.summary.count;
    const balance = Number(detail.balances.find(person => person.id === state.user.id)?.balance || 0);
    $('#balance').textContent = money(Math.abs(balance));
    $('#balance-label').textContent = balance > 0 ? 'You are owed' : balance < 0 ? 'You owe' : 'All settled up';
    $('#search').value = '';
    $('#list-caption').textContent = detail.summary.count > 100 ? `Showing the latest 100 of ${detail.summary.count} expenses. Search filters these rows.` : 'The little things, and the bigger ones.';
    renderExpenses(); renderBalances(); renderBudgets();
    $('#add-expense').disabled = false;
    $('#record-payment').disabled = false;
  } catch (error) {
    if (request === state.request) {
      notice(error.message);
      $('#expenses-body').replaceChildren();
      $('#balances-list').replaceChildren();
      $('#budgets-list').replaceChildren();
      $('#payments-list').replaceChildren();
      for (const selector of ['#total', '#share', '#balance']) $(selector).textContent = '—';
    }
  } finally {
    if (request === state.request) {
      $('#workspace').setAttribute('aria-busy', 'false');
      $('.stats').classList.remove('loading');
      $('.content-card').classList.remove('loading');
    }
  }
}
function renderExpenses() {
  if (!state.detail) return;
  const term = $('#search').value.trim().toLowerCase();
  const expenses = state.detail.expenses.filter(expense => `${expense.description} ${expense.category} ${expense.payer}`.toLowerCase().includes(term));
  $('#expenses-body').innerHTML = expenses.map(expense => `<tr>
    <td><div class="expense-cell"><span class="category-icon" aria-hidden="true">${icons[expense.category] || '·'}</span><div><div class="expense-name">${escapeHTML(expense.description || 'Expense')}</div><div class="expense-meta">${escapeHTML(expense.category || 'Other')} · ${expense.participants} ${expense.participants === 1 ? 'person' : 'people'}</div></div></div></td>
    <td>${expense.payer_id === state.user.id ? 'You' : escapeHTML(expense.payer || 'Former member')}</td><td class="date-cell">${shortDate(expense.date)}</td><td class="number amount">${money(expense.amount)}</td><td class="number">${money(expense.your_share)}</td></tr>`).join('');
  $('#expenses-empty').hidden = expenses.length > 0;
  $('#expenses-empty').textContent = term ? 'No expenses match your search.' : (selectedPeriod() === 'all' ? 'No expenses yet. Add one to get started.' : 'No expenses in this month. Choose All time above to see other dates.');
}
function renderBalances() {
  $('#balances-list').innerHTML = state.detail.balances.map(person => {
    const value = Number(person.balance);
    return `<div class="balance-row"><div class="person"><span class="avatar" aria-hidden="true">${escapeHTML(initials(person.name))}</span><span>${escapeHTML(person.name)}${person.id === state.user.id ? ' (you)' : ''}</span></div><div class="balance-amount ${value > 0 ? 'positive' : value < 0 ? 'negative' : ''}"><strong>${money(Math.abs(value))}</strong><small>${value > 0 ? 'is owed' : value < 0 ? 'owes the group' : 'settled up'}</small></div></div>`;
  }).join('');
  $('#payments-list').innerHTML = state.detail.payments.map(payment => `<div class="balance-row"><div><strong>${escapeHTML(payment.payer || 'Former member')} → ${escapeHTML(payment.payee || 'Former member')}</strong><p class="muted">${shortDate(payment.date)} · ${escapeHTML(payment.status)}</p></div><strong>${money(payment.amount)}</strong></div>`).join('') || '<p class="muted">No repayments yet.</p>';
}
function renderBudgets() {
  $('#budgets-empty').hidden = state.detail.budgets.length > 0;
  $('#budgets-list').innerHTML = state.detail.budgets.map(budget => {
    const remaining = Number(budget.limit) - Number(budget.spent);
    const percentage = Math.max(0, Math.min(100, Number(budget.spent) / Number(budget.limit) * 100));
    return `<article class="budget-card"><div class="budget-top"><strong>${escapeHTML(budget.category)}</strong><small>${money(budget.spent)} of ${money(budget.limit)}</small></div><progress value="${percentage}" max="100" class="${remaining < 0 ? 'over' : ''}" aria-label="${escapeHTML(budget.category)} budget used"></progress><div class="budget-bottom"><span>${shortDate(budget.start)} – ${shortDate(budget.end)}</span><span class="${remaining < 0 ? 'negative' : ''}">${money(Math.abs(remaining))} ${remaining < 0 ? 'over budget' : 'left'}</span></div></article>`;
  }).join('');
}
function selectTab(name) {
  for (const button of document.querySelectorAll('[data-tab]')) {
    const active = button.dataset.tab === name;
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
    $(`#${button.dataset.tab}-panel`).hidden = !active;
  }
}
function openExpense() {
  if (!state.detail) return;
  const form = $('#expense-form');
  form.reset();
  const now = new Date();
  form.elements.date.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  $('#payer-note').textContent = `Paid by ${state.user.name} · ${state.group.name}`;
  $('#participants').innerHTML = state.detail.members.map(member => `<label><input type="checkbox" name="participant" value="${member.id}" checked>${escapeHTML(member.name)}${member.id === state.user.id ? ' (you)' : ''}</label>`).join('');
  $('#form-error').hidden = true;
  $('#expense-dialog').showModal();
  form.elements.description.focus();
}
$('#expense-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const participants = formData.getAll('participant').map(Number);
  const errorNode = $('#form-error');
  if (!participants.length) { errorNode.textContent = 'Choose at least one person to split with.'; errorNode.hidden = false; return; }
  const button = $('#save-expense');
  button.disabled = true; button.textContent = 'Saving…'; errorNode.hidden = true;
  const group = state.group;
  try {
    await api(`/groups/${group.id}/expenses`, { method: 'POST', body: JSON.stringify({ user_id: state.user.id, description: formData.get('description'), amount: formData.get('amount'), date: formData.get('date'), category: formData.get('category'), participants }) });
    $('#expense-dialog').close();
    $('#period-mode').value = 'all';
    $('#month-label').hidden = true;
    selectTab('expenses');
    await loadGroup(group);
    notice('Expense saved and split between the selected members. Showing all dates so older expenses stay visible.', 'success');
  } catch (error) { errorNode.textContent = error.message; errorNode.hidden = false; }
  finally { button.disabled = false; button.textContent = 'Save expense'; }
});
function paymentLimit() {
  const own = state.detail.balances.find(person => person.id === state.user.id);
  const payee = state.detail.balances.find(person => person.id === Number($('#payment-payee').value));
  const cents = Math.max(0, Math.min(-Math.round(Number(own?.balance || 0) * 100), Math.round(Number(payee?.balance || 0) * 100)));
  $('#payment-amount').max = (cents / 100).toFixed(2);
  $('#payment-amount').value = (cents / 100).toFixed(2);
  $('#payment-limit').textContent = `You can repay up to ${money(cents / 100)} to this member based on your group's net balances.`;
}
function openPayment() {
  if (!state.detail) return;
  const own = Number(state.detail.balances.find(person => person.id === state.user.id)?.balance || 0);
  const recipients = state.detail.balances.filter(person => person.id !== state.user.id && Number(person.balance) > 0);
  const canPay = own < 0 && recipients.length > 0;
  $('#payment-note').textContent = canPay ? `${state.user.name} owes ${money(-own)} in ${state.group.name}.` : own > 0 ? `You're owed ${money(own)}. Choose a member who owes money in “Viewing as” to record their repayment.` : 'You have nothing to repay in this group.';
  $('#payment-payee').innerHTML = recipients.map(person => `<option value="${person.id}">${escapeHTML(person.name)} · owed ${money(person.balance)}</option>`).join('');
  $('#payment-fields').hidden = !canPay;
  $('#save-payment').hidden = !canPay;
  $('#payment-error').hidden = true;
  if (canPay) paymentLimit();
  $('#payment-dialog').showModal();
}
$('#record-payment').addEventListener('click', openPayment);
$('#payment-payee').addEventListener('change', paymentLimit);
for (const id of ['close-payment', 'cancel-payment']) $(`#${id}`).addEventListener('click', () => $('#payment-dialog').close());
$('#payment-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#save-payment');
  const errorNode = $('#payment-error');
  button.disabled = true; button.textContent = 'Saving…'; errorNode.hidden = true;
  try {
    await api(`/groups/${state.group.id}/payments`, { method: 'POST', body: JSON.stringify({user_id: state.user.id, payee_id: Number($('#payment-payee').value), amount: $('#payment-amount').value}) });
    $('#payment-dialog').close();
    selectTab('balances');
    await loadGroup(state.group);
    notice('Demo repayment recorded. Both balances have been updated; no real money was transferred.', 'success');
  } catch (error) { errorNode.textContent = error.message; errorNode.hidden = false; }
  finally { button.disabled = false; button.textContent = 'Record demo payment'; }
});
function updateMemberPicker() {
  const term = $('#member-search').value.trim().toLowerCase();
  for (const label of document.querySelectorAll('#group-members label')) label.hidden = !label.textContent.toLowerCase().includes(term);
  const count = document.querySelectorAll('#group-members input:checked').length;
  $('#member-count').textContent = `${count + 1} member${count ? 's' : ''} including you. You can add others now or start on your own.`;
}
function openGroup() {
  if (!state.user) return;
  $('#group-form').reset();
  $('#group-error').hidden = true;
  $('#group-creator').textContent = `${state.user.name} will be added automatically as the group admin.`;
  $('#group-members').innerHTML = state.users.filter(person => person.id !== state.user.id).map(person => `<label><input type="checkbox" name="member" value="${person.id}">${escapeHTML(person.name)}</label>`).join('');
  updateMemberPicker();
  $('#group-dialog').showModal();
  $('#group-form').elements.name.focus();
}
$('#new-group').addEventListener('click', openGroup);
$('#member-search').addEventListener('input', updateMemberPicker);
$('#group-members').addEventListener('change', updateMemberPicker);
for (const id of ['close-group', 'cancel-group']) $(`#${id}`).addEventListener('click', () => $('#group-dialog').close());
$('#group-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = $('#save-group');
  const errorNode = $('#group-error');
  button.disabled = true; button.textContent = 'Creating…'; errorNode.hidden = true;
  try {
    const result = await api('/groups', { method: 'POST', body: JSON.stringify({user_id: state.user.id, name: form.get('name'), type: form.get('type'), members: form.getAll('member').map(Number)}) });
    store(`divvy.demo.group.${state.user.id}`, result.id);
    // Refresh membership counts for accounts that were previously shown as having no groups.
    const memberIds = new Set([state.user.id, ...form.getAll('member').map(Number)]);
    for (const user of state.users) if (memberIds.has(user.id)) user.group_count += 1;
    for (const option of $('#user-select').options) {
      const user = state.users.find(person => person.id === Number(option.value));
      if (user) option.textContent = `${user.name}${user.group_count ? '' : ' (no groups)'}`;
    }
    $('#group-dialog').close();
    $('#period-mode').value = 'all'; $('#month-label').hidden = true;
    selectTab('expenses');
    await loadUser();
    notice('Group created. You can add your first expense now.', 'success');
  } catch (error) { errorNode.textContent = error.message; errorNode.hidden = false; }
  finally { button.disabled = false; button.textContent = 'Create group'; }
});
$('#add-expense').addEventListener('click', openExpense);
$('#close-dialog').addEventListener('click', () => $('#expense-dialog').close());
$('#cancel-expense').addEventListener('click', () => $('#expense-dialog').close());
$('#search').addEventListener('input', renderExpenses);
$('#period-mode').addEventListener('change', () => { $('#month-label').hidden = selectedPeriod() === 'all'; notice('', 'success'); loadGroup(state.group); });
$('#month').addEventListener('change', () => { notice('', 'success'); loadGroup(state.group); });
$('#user-select').addEventListener('change', loadUser);
const tabs = [...document.querySelectorAll('[data-tab]')];
for (const button of tabs) {
  button.addEventListener('click', () => selectTab(button.dataset.tab));
  button.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.indexOf(button);
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next.dataset.tab); next.focus();
  });
}
async function start() {
  const now = new Date();
  $('#month').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  try {
    const result = await api('/users');
    state.users = result.users;
    if (!state.users.length) throw new Error('No demo users found. Load the sample data into your empty database first.');
    $('#user-select').innerHTML = state.users.map(user => `<option value="${user.id}">${escapeHTML(user.name)}${user.group_count ? '' : ' (no groups)'}</option>`).join('');
    const selected = state.users.find(user => user.id === Number(stored('divvy.demo.user'))) || state.users.find(user => user.group_count > 0 && user.expense_count > 0) || state.users.find(user => user.group_count > 0) || state.users[0];
    $('#user-select').value = selected.id;
    $('#user-select').disabled = false;
    $('#new-group').disabled = false;
    await loadUser();
  } catch (error) { $('#workspace').hidden = true; $('#groups').textContent = 'Database unavailable.'; notice(error.message); }
}
start();
