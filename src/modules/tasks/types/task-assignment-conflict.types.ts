export class StaleAssigneeDiscoveryException extends Error {
  constructor(public readonly actualAssigneeId: string | null) {
    super(`Task assignee altered prior to lock acquisition.`);
  }
}
