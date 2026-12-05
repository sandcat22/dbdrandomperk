const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { selectPerksWithPriority } = require('../js/dbdrandomperk.js');

const readScript = name => fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8');
const context = vm.createContext({});
vm.runInContext(readScript('library.js'), context);
const { newContent, killers, survivors, killerPerkData, survivorPerkData } = vm.runInContext(
    '({ newContent, killers, survivors, killerPerkData, survivorPerkData })', context
);

for (const [group, characters, perks] of [
    ['killers', killers, killerPerkData],
    ['survivors', survivors, survivorPerkData]
]) {
    for (const id of newContent[group]) {
        const character = characters.find(entry => entry.id === id);
        assert.ok(character, `Unknown character: ${group}/${id}`);
        assert.ok(perks.some(perk => perk.category === character.name), `No perks for ${character.name}`);
    }
}

const newPerks = Array.from({ length: 6 }, (_, index) => ({
    name: `New ${index + 1}`,
    category: 'New'
}));
const generalPerks = Array.from({ length: 5 }, (_, index) => ({
    name: `General ${index + 1}`,
    category: 'General'
}));
const categories = new Set(['New']);

const threeNew = selectPerksWithPriority(
    [...newPerks.slice(0, 3), newPerks[0], ...generalPerks], categories, 3, []
);
assert.equal(threeNew.length, 3);
assert.equal(new Set(threeNew.map(perk => perk.name)).size, 3);
assert.ok(newPerks.slice(0, 3).every(perk => threeNew.includes(perk)));

const shortfall = selectPerksWithPriority(
    [...newPerks.slice(0, 3), newPerks[0], ...generalPerks], categories, 4, []
);
assert.equal(shortfall.length, 3);
assert.equal(new Set(shortfall.map(perk => perk.name)).size, 3);
assert.ok(newPerks.slice(0, 3).every(perk => shortfall.includes(perk)));
assert.ok(shortfall.every(perk => perk.category === 'New'));

const sixNew = selectPerksWithPriority([...newPerks, ...generalPerks], categories, 4, []);
assert.equal(sixNew.length, 4);
assert.equal(new Set(sixNew).size, 4);
assert.ok(sixNew.every(perk => newPerks.includes(perk)));

const locked = selectPerksWithPriority(
    [...newPerks.slice(0, 3), ...generalPerks], categories, 3, [newPerks[0].name]
);
assert.equal(locked.length, 2);
assert.ok(!locked.includes(newPerks[0]));
assert.ok(locked.includes(newPerks[1]) && locked.includes(newPerks[2]));
assert.ok(locked.every(perk => perk.category === 'New'));

vm.runInContext(readScript('dbdrandomperk.js'), context);

const slotContext = vm.createContext({
    killers: [{ id: 'new-killer', name: 'New' }],
    newContent: { killers: ['new-killer'] },
    killerPerkData: [...newPerks.slice(0, 3), newPerks[0], ...generalPerks]
});
vm.runInContext(readScript('dbdrandomperk.js'), slotContext);
const runSlotTest = source => vm.runInContext(source, slotContext);

assert.equal(runSlotTest('getPerkSlotCount()'), 4);
assert.equal(runSlotTest('dbdBucket.newPerksOnly = true; getPerkSlotCount()'), 3);

const selected = runSlotTest('getRandomPerks(killerPerkData)');
assert.deepEqual(Array.from(selected, perk => perk.name).sort(), newPerks.slice(0, 3).map(perk => perk.name));
const rerolled = runSlotTest('getRandomPerks(killerPerkData, 2, [killerPerkData[0].name])');
assert.deepEqual(Array.from(rerolled, perk => perk.name).sort(), newPerks.slice(1, 3).map(perk => perk.name));

slotContext.killerPerkData.splice(3, 1);
const elements = new Map();
for (let index = 1; index <= 4; index++) {
    for (const prefix of ['card', 'img', 'bg', 'name', 'cat', 'tierBox']) {
        const classes = new Set();
        elements.set(prefix + index, {
            style: {},
            classList: {
                add: (...names) => names.forEach(name => classes.add(name)),
                remove: (...names) => names.forEach(name => classes.delete(name)),
                contains: name => classes.has(name)
            }
        });
    }
}
elements.set('speedRange', { value: '0' });
elements.set('averageScoreDisplay', {});
slotContext.document = { getElementById: id => elements.get(id) || null };
slotContext.Image = class {};
slotContext.requestAnimationFrame = () => {};
slotContext.alert = message => assert.fail(message);
const timers = [];
slotContext.setTimeout = callback => timers.push(callback);

function spin(expectedSpinningSlots) {
    runSlotTest('startSequence()');
    assert.deepEqual(Array.from(runSlotTest('animationContext.activeSlots.keys()')), expectedSpinningSlots);
    while (timers.length) timers.shift()();
    for (let index = 1; index <= 4; index++) {
        assert.ok(!elements.get(`card${index}`).classList.contains('slot-hidden'));
    }
    const perks = Array.from(runSlotTest('dbdBucket.currentSpunPerks'));
    assert.equal(perks.length, 4);
    return perks;
}

function assertFourFilled(perks) {
    assert.ok(perks.every(Boolean));
    assert.equal(new Set(perks.map(perk => perk.name)).size, 4);
}

runSlotTest('dbdBucket.newPerksOnly = false');
assertFourFilled(spin(['p1', 'p2', 'p3', 'p4']));
runSlotTest('dbdBucket.newPerksOnly = true');
const threeSlots = spin(['p1', 'p2', 'p3']);
assert.deepEqual(threeSlots.slice(0, 3).map(perk => perk.name).sort(),
    newPerks.slice(0, 3).map(perk => perk.name));
assert.equal(threeSlots[3], null);
assert.equal(elements.get('img4').style.display, 'none');
assert.equal(elements.get('bg4').style.display, 'none');
assert.equal(elements.get('tierBox4').style.display, 'none');
assert.equal(elements.get('name4').innerText, '');
assert.equal(elements.get('cat4').innerText, '');
assert.equal(elements.get('averageScoreDisplay').innerText, '3.00');
assert.ok(!elements.get('card4').classList.contains('selected'));
runSlotTest('toggleLock(4); toggleLock(2)');
assert.ok(!elements.get('card4').classList.contains('locked'));
assert.ok(elements.get('card2').classList.contains('locked'));
const lockedSlots = spin(['p1', 'p3']);
assert.equal(lockedSlots[1], threeSlots[1]);
assert.equal(lockedSlots[3], null);
assert.deepEqual(lockedSlots.slice(0, 3).map(perk => perk.name).sort(),
    newPerks.slice(0, 3).map(perk => perk.name));

slotContext.killerPerkData.push(newPerks[3]);
assert.equal(runSlotTest('getPerkSlotCount()'), 4);
runSlotTest('toggleLock(2)');
for (const extraPerks of [[], newPerks.slice(4)]) {
    slotContext.killerPerkData.push(...extraPerks);
    const fullSlots = spin(['p1', 'p2', 'p3', 'p4']);
    assertFourFilled(fullSlots);
    assert.ok(fullSlots.every(perk => perk.category === 'New'));
}
slotContext.newContent.killers = [];
assert.equal(runSlotTest('getPerkSlotCount()'), 4);
assertFourFilled(spin(['p1', 'p2', 'p3', 'p4']));

assert.ok(vm.runInContext(`
    dbdBucket.newPerksOnly = true;
    dbdBucket.currentFilterType = 'chosung';
    dbdBucket.currentChosungFilter = ['ㄱ'];
    const pool = [{ name: '가', category: 'General' }, { name: '나', category: 'General' }];
    const fallback = getRandomPerks(pool);
    fallback.length === 1 && fallback[0] === pool[0];
`, context));

console.log('New-only tests passed.');
