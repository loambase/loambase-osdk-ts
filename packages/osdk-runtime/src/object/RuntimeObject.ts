import type { OntologyClient } from '../client/OntologyClient.js';
import { RuntimeLinkNavigator } from '../link/RuntimeLinkNavigator.js';
import type { RuntimeCallOptions } from '../utils/http.js';
import type {
  DeleteOptions,
  MutationOptions,
  MutationResult,
  ObjectProperties,
  PrimaryKey,
} from '../types/index.js';

export class RuntimeObject<T extends object = ObjectProperties> {
  private _properties: Partial<T>;

  constructor(
    readonly client: OntologyClient,
    readonly objectTypeName: string,
    readonly primaryKey: PrimaryKey,
    properties?: Partial<T>,
  ) {
    this._properties = { ...properties } as Partial<T>;
  }

  get properties(): Readonly<Partial<T>> {
    return { ...this._properties };
  }

  get<K extends keyof T>(propertyName: K): T[K] | undefined {
    return this._properties[propertyName] as T[K] | undefined;
  }

  set<K extends keyof T>(propertyName: K, value: T[K]): this {
    this._properties = { ...this._properties, [propertyName]: value };
    return this;
  }

  patch(properties: Partial<T>): this {
    this._properties = { ...this._properties, ...properties };
    return this;
  }

  async refresh(): Promise<this> {
    const repo = this.client.repository<T>(this.objectTypeName);
    const refreshed = await repo.get(this.primaryKey);
    this._properties = refreshed.properties as Partial<T>;
    return this;
  }

  async update(
    changes: Partial<T> | Record<string, unknown>,
    options?: MutationOptions,
  ): Promise<this> {
    const repo = this.client.repository<T>(this.objectTypeName);
    const updated = await repo.update(this.primaryKey, changes, options);
    this._properties = updated.properties as Partial<T>;
    return this;
  }

  async delete(options?: DeleteOptions): Promise<void> {
    const repo = this.client.repository<T>(this.objectTypeName);
    await repo.delete(this.primaryKey, options);
  }

  navigate<TTarget extends object = ObjectProperties>(
    linkName: string,
  ): RuntimeLinkNavigator<TTarget> {
    return new RuntimeLinkNavigator<TTarget>(this.client, this, linkName);
  }

  async link(
    linkName: string,
    targetPrimaryKey: PrimaryKey,
    options?: RuntimeCallOptions,
  ): Promise<MutationResult> {
    const repo = this.client.repository<T>(this.objectTypeName);
    return repo.link(this.primaryKey, linkName, targetPrimaryKey, options);
  }

  async unlink(
    linkName: string,
    targetPrimaryKey: PrimaryKey,
    options?: RuntimeCallOptions,
  ): Promise<MutationResult> {
    const repo = this.client.repository<T>(this.objectTypeName);
    return repo.unlink(this.primaryKey, linkName, targetPrimaryKey, options);
  }

  toJSON(): Record<string, unknown> {
    return {
      objectTypeName: this.objectTypeName,
      primaryKey: this.primaryKey,
      properties: this._properties,
    };
  }
}
