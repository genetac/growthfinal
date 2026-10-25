/* RC39 — Growth Experiment Engine: measurable optimization with lineage
   (blueprint §38–§42).

   Clean-room reimplementation of the experiment-tree discipline observed in
   OpenResearch (MIT): an experiment lineage where new rounds descend from
   confirmed winners, every run is tied to its measurement, and answered nodes
   freeze so history is never rewritten. No OpenResearch source is copied.

   Enforced here:
   - §38 lineage: baseline -> variants -> winner -> next round; NO flat endless
     fan and NO meaningless single-child chains (both produce explicit warnings);
   - §39 node states PROVISIONAL/RUNNING/ANSWERED/FAILED_TO_RUN/FROZEN;
   - §40 frozen result rule: a valid answer freezes the node; FAILED_TO_RUN nodes
     may be repaired back to PROVISIONAL; nothing rewrites a frozen node;
   - §41 MeasurementContract: comparable variants share metric definitions,
     window, baseline rules, success criteria and missing-data policy
     (UNVERIFIABLE | WAIT | PARTIAL);
   - §42 UNVERIFIABLE is not failure: unverifiable measurements route to the
     repair path, never to a fabricated negative answer. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const arr = v => Array.isArray(v) ? v : [];
  const iso = now => new Date(now()).toISOString();

  const NODE_STATES = Object.freeze(['PROVISIONAL', 'RUNNING', 'ANSWERED', 'FAILED_TO_RUN', 'FROZEN']);
  const MISSING_DATA_POLICIES = Object.freeze(['UNVERIFIABLE', 'WAIT', 'PARTIAL']);
  const CRITERIA_OPERATORS = Object.freeze(['>=', '<=', '>', '<', '==']);

  /* Lineage hygiene thresholds (§38). */
  const LINEAGE_GUARDS = Object.freeze({ maxFanWithoutWinner: 6, singleChildChainHint: 'A single-child chain proves nothing — add a real variant or descend from a confirmed winner.' });

  function evaluateCriterion(criterion, value) {
    if (typeof value !== 'number' || !isFinite(value)) return 'NOT_EVALUABLE';
    const target = Number(criterion.value);
    switch (criterion.operator) {
      case '>=': return value >= target;
      case '<=': return value <= target;
      case '>': return value > target;
      case '<': return value < target;
      case '==': return value === target;
      default: return 'NOT_EVALUABLE';
    }
  }

  function createExperimentEngine(deps = {}) {
    const { store, ledger, now = () => Date.now(), idFactory } = deps || {};
    if (!store) throw new Error('createExperimentEngine: store is required');
    if (!ledger) throw new Error('createExperimentEngine: ledger is required');
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const stamp = () => iso(now);

    const need = (entity, type, id) => {
      const e = store.get(type, id);
      if (!e) throw new Error(`${entity} not found: ${id}`);
      return e;
    };

    /* ---------- §41 MeasurementContract ---------- */

    function createMeasurementContract(input) {
      const metrics = arr(input?.metrics).map(t).filter(Boolean);
      if (!metrics.length) throw new Error('createMeasurementContract: metrics[] is required');
      const successCriteria = arr(input?.successCriteria).map(c => ({
        metricId: t(c?.metricId), operator: CRITERIA_OPERATORS.includes(c?.operator) ? c.operator : '>=',
        value: Number(c?.value)
      })).filter(c => c.metricId && isFinite(c.value));
      const missingDataPolicy = MISSING_DATA_POLICIES.includes(input?.missingDataPolicy) ? input.missingDataPolicy : 'UNVERIFIABLE';
      const contract = {
        id: nextId('mc'), metrics,
        measurementWindow: input?.measurementWindow || null,   /* e.g. { days: 28 } */
        successCriteria,
        dataSources: arr(input?.dataSources).map(t),
        missingDataPolicy,
        baselineRules: input?.baselineRules || { rule: 'pre-period average, never post-hoc' },
        normalization: input?.normalization || null,
        createdAt: stamp()
      };
      store.put('measurementContracts', contract);
      ledger.append({
        type: 'measurement_contract_created', entityType: 'measurement_contract', entityId: contract.id,
        reason: `Contract over ${metrics.join(', ')}; missing data policy ${missingDataPolicy}.`,
        payload: { metrics, missingDataPolicy, criteria: successCriteria.length }
      });
      return store.get('measurementContracts', contract.id);
    }

    /* ---------- §38 GrowthExperiment ---------- */

    function createExperiment(input) {
      const workspaceId = t(input?.workspaceId);
      const businessId = t(input?.businessId);
      const name = t(input?.name);
      if (!workspaceId || !businessId) throw new Error('createExperiment: workspaceId and businessId are required');
      if (!name) throw new Error('createExperiment: name is required');
      const b = store.get('businesses', businessId);
      if (!b) throw new Error(`createExperiment: business not found: ${businessId}`);
      const contract = input?.measurementContractId
        ? need('MeasurementContract', 'measurementContracts', t(input.measurementContractId))
        : createMeasurementContract(input);
      const id = nextId('exp');
      const experiment = {
        id, workspaceId, businessId, name,
        hypothesis: t(input?.hypothesis) || name,
        measurementContractId: contract.id,
        nodeIds: [], winnerNodeIds: [],
        createdAt: stamp()
      };
      store.put('experiments', experiment);
      ledger.append({
        type: 'experiment_created', entityType: 'experiment', entityId: id, businessId,
        actor: input?.actor, evidenceRefs: arr(input?.evidenceRefs).map(t),
        reason: `Experiment created: ${experiment.hypothesis.slice(0, 140)}`,
        payload: { name, measurementContractId: contract.id }
      });
      return store.get('experiments', id);
    }

    /* ---------- §39 nodes with lineage hygiene ---------- */

    function addNode(input) {
      const experiment = need('Experiment', 'experiments', t(input?.experimentId));
      const hypothesis = t(input?.hypothesis);
      if (!hypothesis) throw new Error('addNode: hypothesis is required');
      const warnings = [];
      let parentId = null;
      if (input?.parentId) {
        const parent = need('ExperimentNode', 'experimentNodes', t(input.parentId));
        if (parent.experimentId !== experiment.id) throw new Error('addNode: parent node belongs to a different experiment');
        if (parent.state !== 'FROZEN') {
          throw new Error(`addNode: parent ${parent.id} is ${parent.state} — new rounds descend only from FROZEN nodes (§40)`);
        }
        parentId = parent.id;
        /* §38 guards: flat fan and single-child chains are design smells. */
        const siblings = experiment.nodeIds.map(id => store.get('experimentNodes', id)).filter(n => n && n.parentId === parentId);
        if (siblings.length >= LINEAGE_GUARDS.maxFanWithoutWinner && !experiment.winnerNodeIds.length) {
          warnings.push(`FLAT_FAN: parent already has ${siblings.length} children with no confirmed winner — confirm a winner before fanning further.`);
        }
        if (siblings.length === 0 && !experiment.winnerNodeIds.includes(parentId)) {
          warnings.push(LINEAGE_GUARDS.singleChildChainHint);
        }
      }
      const node = {
        id: nextId('exn'), experimentId: experiment.id, parentId,
        hypothesis, changeSet: input?.changeSet || null,
        measurementContractId: experiment.measurementContractId, /* siblings always share the contract (§41) */
        state: 'PROVISIONAL',
        baselineMetricSnapshotId: null, resultMetricSnapshotId: null,
        baseline: null, result: null,
        evidenceIds: arr(input?.evidenceRefs).map(t),
        frozenAt: null, repairedCount: 0,
        createdAt: stamp(), warnings
      };
      store.put('experimentNodes', node);
      experiment.nodeIds.push(node.id);
      store.put('experiments', experiment);
      ledger.append({
        type: 'experiment_node_added', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
        actor: input?.actor, evidenceRefs: node.evidenceIds,
        reason: `Node added to experiment ${experiment.name}${parentId ? ' branching from ' + parentId : ' (baseline round)'}: ${hypothesis.slice(0, 120)}`,
        payload: { parentId, warnings }
      });
      return { node: store.get('experimentNodes', node.id), warnings };
    }

    /* startNode: baseline must be captured BEFORE the change is live. */
    function startNode(nodeId, input = {}) {
      const node = need('ExperimentNode', 'experimentNodes', nodeId);
      if (node.state !== 'PROVISIONAL') throw new Error(`startNode: node is ${node.state}, only PROVISIONAL nodes start`);
      const experiment = need('Experiment', 'experiments', node.experimentId);
      const contract = need('MeasurementContract', 'measurementContracts', node.measurementContractId);
      /* Baseline inheritance: children descend from the winner's measured result
         so each round accumulates improvement (§63 step 38). */
      let baseline = null;
      if (node.parentId) {
        const parent = store.get('experimentNodes', node.parentId);
        if (parent?.result?.values) baseline = { ...parent.result.values, source: `parent:${parent.id}` };
      }
      baseline = input.baseline && typeof input.baseline === 'object' ? { ...input.baseline, source: input.baseline.source || 'operator-provided' } : baseline;
      const snapshotId = nextId('msr');
      store.put('artifacts', {
        id: snapshotId, workspaceId: experiment.workspaceId, businessId: experiment.businessId,
        path: `/business/${experiment.businessId}/experiments/${experiment.id}/${node.id}/baseline.json`,
        contentType: 'application/json',
        content: { metrics: contract.metrics, baseline, capturedAt: stamp() },
        createdAt: stamp()
      });
      node.baselineMetricSnapshotId = snapshotId;
      node.baseline = baseline;
      node.state = 'RUNNING';
      store.put('experimentNodes', node);
      ledger.append({
        type: 'experiment_node_started', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
        evidenceRefs: [snapshotId],
        reason: `Node started; baseline ${baseline ? 'captured' : 'NOT_PROVIDED (first round may start without one if the contract permits)'}.`,
        payload: { baseline: baseline ? contract.metrics : null }
      });
      return store.get('experimentNodes', node.id);
    }

    /* recordNodeResult: applies the MeasurementContract honestly. */
    function recordNodeResult(nodeId, input = {}) {
      const node = need('ExperimentNode', 'experimentNodes', nodeId);
      if (node.state !== 'RUNNING') throw new Error(`recordNodeResult: node is ${node.state}, results are recorded for RUNNING nodes`);
      const experiment = need('Experiment', 'experiments', node.experimentId);
      const contract = need('MeasurementContract', 'measurementContracts', node.measurementContractId);
      const observations = (input.values && typeof input.values === 'object') ? input.values : {};

      const values = {};
      const missing = [];
      for (const metricId of contract.metrics) {
        const v = observations[metricId];
        if (typeof v === 'number' && isFinite(v)) values[metricId] = v;
        else missing.push(metricId); /* unknown stays absent — never zero (§23) */
      }

      if (missing.length && contract.missingDataPolicy === 'WAIT') {
        return { status: 'WAITING_FOR_DATA', nodeId, missing, reason: `Waiting for ${missing.join(', ')} per the contract's WAIT policy.` };
      }

      /* Evaluate success criteria over the values we have. */
      const criteriaResults = contract.successCriteria.map(c => ({
        metricId: c.metricId, operator: c.operator, target: c.value,
        observed: values[c.metricId] !== undefined ? values[c.metricId] : null,
        met: evaluateCriterion(c, values[c.metricId])
      }));
      const evaluable = criteriaResults.filter(r => r.met !== 'NOT_EVALUABLE');
      const answered = missing.length === 0 || contract.missingDataPolicy === 'PARTIAL';

      if (!answered) {
        /* UNVERIFIABLE policy with missing required metrics: the hypothesis
           cannot be answered — a measurement failure, never a negative result
           (§42). Route to the repair path. */
        node.state = 'FAILED_TO_RUN';
        node.result = { state: 'UNVERIFIABLE', values, missing, recordedAt: stamp() };
        store.put('experimentNodes', node);
        ledger.append({
          type: 'experiment_node_result_recorded', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
          evidenceRefs: arr(input.evidenceRefs).map(t),
          reason: `Measurement unverifiable: ${missing.join(', ')} missing. UNVERIFIABLE is not failure — repair or re-measure.`,
          payload: { missing, policy: contract.missingDataPolicy }
        });
        return { status: 'UNVERIFIABLE', nodeId, missing, reason: 'required metrics missing under the UNVERIFIABLE policy' };
      }

      const snapshotId = nextId('msr');
      store.put('artifacts', {
        id: snapshotId, workspaceId: experiment.workspaceId, businessId: experiment.businessId,
        path: `/business/${experiment.businessId}/experiments/${experiment.id}/${node.id}/result.json`,
        contentType: 'application/json',
        content: { values, criteriaResults, partial: missing.length > 0, recordedAt: stamp() },
        createdAt: stamp()
      });
      node.resultMetricSnapshotId = snapshotId;
      node.result = {
        state: 'ANSWERED', values, missing, partial: missing.length > 0,
        success: evaluable.length ? evaluable.every(r => r.met === true) : null,
        criteriaResults, recordedAt: stamp()
      };
      node.state = 'ANSWERED';
      store.put('experimentNodes', node);
      ledger.append({
        type: 'experiment_node_result_recorded', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
        evidenceRefs: [snapshotId, ...arr(input.evidenceRefs).map(t)],
        reason: `Result recorded${node.result.partial ? ' (PARTIAL coverage)' : ''}: success=${node.result.success === null ? 'NOT_EVALUABLE' : node.result.success}.`,
        payload: { values, partial: node.result.partial, success: node.result.success }
      });
      /* §40: a valid answer freezes the node immediately. */
      const frozen = freezeNode(nodeId, { automatic: true });
      return { status: 'ANSWERED', nodeId, result: node.result, frozen: frozen.status === 'FROZEN' };
    }

    /* failNode: runtime/setup failure without answering (§40). */
    function failNode(nodeId, input = {}) {
      const node = need('ExperimentNode', 'experimentNodes', nodeId);
      if (!['RUNNING', 'PROVISIONAL'].includes(node.state)) throw new Error(`failNode: node is ${node.state}`);
      node.state = 'FAILED_TO_RUN';
      node.result = { state: 'FAILED_TO_RUN', reason: t(input?.reason) || 'runtime failure', recordedAt: stamp() };
      store.put('experimentNodes', node);
      const experiment = need('Experiment', 'experiments', node.experimentId);
      ledger.append({
        type: 'experiment_node_result_recorded', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
        reason: `Node failed to run: ${t(input?.reason) || 'runtime failure'}. The hypothesis is unanswered, not disproven.`,
        payload: { failedToRun: true }
      });
      return store.get('experimentNodes', node.id);
    }

    /* repairNode: FAILED_TO_RUN -> PROVISIONAL (§40). */
    function repairNode(nodeId, input = {}) {
      const node = need('ExperimentNode', 'experimentNodes', nodeId);
      if (node.state !== 'FAILED_TO_RUN') throw new Error(`repairNode: node is ${node.state}, only FAILED_TO_RUN nodes are repaired`);
      const reason = t(input?.reason);
      if (!reason) throw new Error('repairNode: a reason is required');
      node.state = 'PROVISIONAL';
      node.result = null;
      node.repairedCount += 1;
      store.put('experimentNodes', node);
      const experiment = need('Experiment', 'experiments', node.experimentId);
      ledger.append({
        type: 'experiment_node_repaired', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
        reason, payload: { repairedCount: node.repairedCount }
      });
      return store.get('experimentNodes', node.id);
    }

    /* freezeNode: valid answers freeze; frozen nodes are immutable history. */
    function freezeNode(nodeId, input = {}) {
      const node = need('ExperimentNode', 'experimentNodes', nodeId);
      if (node.state === 'FROZEN') return { status: 'ALREADY_FROZEN', nodeId };
      if (node.state !== 'ANSWERED') throw new Error(`freezeNode: node is ${node.state}, only ANSWERED nodes freeze (§40)`);
      node.state = 'FROZEN';
      node.frozenAt = stamp();
      store.put('experimentNodes', node);
      const experiment = need('Experiment', 'experiments', node.experimentId);
      ledger.append({
        type: 'experiment_node_frozen', entityType: 'experiment_node', entityId: node.id, businessId: experiment.businessId,
        evidenceRefs: node.resultMetricSnapshotId ? [node.resultMetricSnapshotId] : [],
        reason: input.automatic
          ? 'Valid answer recorded — node frozen; future changes branch from it, history is never rewritten.'
          : (t(input?.reason) || 'Operator froze an answered node.'),
        payload: { automatic: !!input.automatic }
      });
      return { status: 'FROZEN', nodeId };
    }

    /* promoteWinner: decision event, requires reason; winner must be frozen. */
    function promoteWinner(nodeId, input = {}) {
      const node = need('ExperimentNode', 'experimentNodes', nodeId);
      const reason = t(input?.reason);
      if (!reason) throw new Error('promoteWinner: a reason is required — winner promotion is a decision, never silent');
      if (node.state !== 'FROZEN') throw new Error(`promoteWinner: node is ${node.state}, winners are promoted only from FROZEN nodes`);
      const experiment = need('Experiment', 'experiments', node.experimentId);
      if (node.result?.success === false && !input.override) {
        throw new Error('promoteWinner: this node ANSWERED but did not meet its success criteria — override explicitly if you promote it anyway');
      }
      if (!experiment.winnerNodeIds.includes(node.id)) experiment.winnerNodeIds.push(node.id);
      store.put('experiments', experiment);
      ledger.append({
        type: 'experiment_winner_promoted', entityType: 'experiment', entityId: experiment.id, businessId: experiment.businessId,
        actor: input?.actor, evidenceRefs: node.resultMetricSnapshotId ? [node.resultMetricSnapshotId] : [],
        reason, payload: { nodeId: node.id, values: node.result?.values || null }
      });
      return store.get('experiments', experiment.id);
    }

    function getTree(experimentId) {
      const experiment = need('Experiment', 'experiments', experimentId);
      const nodes = experiment.nodeIds.map(id => store.get('experimentNodes', id)).filter(Boolean);
      const byParent = {};
      for (const n of nodes) {
        const key = n.parentId || 'ROOT';
        if (!byParent[key]) byParent[key] = [];
        byParent[key].push(n.id);
      }
      return {
        experiment, contract: store.get('measurementContracts', experiment.measurementContractId),
        nodes, childrenByParent: byParent, winnerNodeIds: experiment.winnerNodeIds
      };
    }

    return Object.freeze({
      kind: 'scout-experiment-engine',
      version: 'rc39-experiment-v1',
      NODE_STATES, MISSING_DATA_POLICIES, LINEAGE_GUARDS,
      createMeasurementContract, createExperiment, addNode, startNode,
      recordNodeResult, failNode, repairNode, freezeNode, promoteWinner, getTree
    });
  }

  globalThis.ScoutExperimentV3900 = Object.freeze({
    version: 'rc39-experiment-v1',
    NODE_STATES, MISSING_DATA_POLICIES, LINEAGE_GUARDS, evaluateCriterion,
    createExperimentEngine
  });
})();
