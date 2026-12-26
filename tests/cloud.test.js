import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { cloudStore } from '../cloud/storage.js'
import { createAI, lines } from '../server/ai.js'

// Reproduce the SQLite cursor interface without using a cloud account.
function localStorage(db) {
  return {
    sql: {
      exec(query, ...args) {
        if (query.includes('CREATE TABLE')) return db.exec(query)
        const st = db.prepare(query)
        const rows = st.all(...args)
        return {
          toArray: () => rows,
          one: () => rows[0],
          rowsWritten: db.prepare('SELECT changes() AS n').get().n
        }
      }
    },
    transactionSync(callback) {
      db.exec('BEGIN')
      try {
        callback()
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
  }
}
test('Cloud history preserves ordered pages, model patches and recovery between checkpoints', () => {
  const db = new DatabaseSync(':memory:')
  const storage = localStorage(db)
  const s = cloudStore(storage)
  for (let i = 0; i < 267; i++) s.tick('1')
  s.patch(128, 2)
  s.patch(129, 1)
  const page = s.balls(125, 6)
  assert.deepEqual(
    page.map((b) => b.seq),
    [126, 127, 128, 129, 130, 131]
  )
  assert.equal(page[2].commentary, lines(page[2])[2])
  assert.equal(page[3].commentary, lines(page[3])[1])
  const recovered = cloudStore(storage)
  assert.deepEqual(recovered.state, s.state)
  assert.deepEqual(recovered.balls(125, 6), page)
  assert.equal(recovered.tick('Wd').seq, s.state.seq + 1)
  db.close()
})
test('Cloud AI only returns verified text and uses the configured binding', async () => {
  const model = '@cf/ibm-granite/granite-4.0-h-micro'
  const selections = ['b', 'block', 'top', 'invented 999']
  const ai = createAI(null, model, null, 1000, {
    run: async (id, input) => {
      assert.equal(id, model)
      assert.equal(input.max_tokens, 12)
      const value = selections.shift()
      return value === 'top' ? { choices: [{ message: { content: value } }] } : { response: value }
    }
  })
  const db = new DatabaseSync(':memory:')
  const { state } = cloudStore(localStorage(db))
  assert.equal(await ai.comment(state.last), lines(state.last)[1])
  assert.equal(await ai.moderate('inappropriate'), 'block')
  assert.equal((await ai.ask('Who is the top scorer?', state)).source, 'model+scorecard')
  assert.equal(await ai.comment(state.last), null)
  db.close()
})
