# @loambase/osdk-runtime

LoamBase Foundry OSDK 的零外部依赖 TypeScript 运行时，基于标准 `fetch` 提供面向 Ontology 对象的仓库、查询、动作、指标、时序、工作流、因果推演、权限、SSE 事件流与本地 Mock 能力。

## 安装

```bash
npm install @loambase/osdk-runtime
# 或
pnpm add @loambase/osdk-runtime
```

## 快速开始

```typescript
import { OntologyClient, RuntimeObject, RuntimeRepository } from '@loambase/osdk-runtime';

interface Employee {
  id: string;
  name: string;
  department: string;
  salary: number;
}

const client = new OntologyClient({
  baseUrl: 'https://tenant-1.loambase.com',
  authToken: 'pat_xxx',
  headers: {
    'X-Workspace-Id': 'workspace-1',
  },
});

// 注册对象/动作/指标元数据（可选，用于自动解析 objectName）
client
  .registerObjectType({
    objectTypeName: 'employee',
    apiName: 'Employee',
    primaryKeyPropertyApiName: 'id',
  })
  .registerActionType({
    actionApiName: 'promote-employee',
    apiName: 'promoteEmployee',
    objectTypeName: 'employee',
  });

const employees: RuntimeRepository<Employee> = client.repository('employee');

// 创建对象
const alice = await employees.create({
  id: 'alice',
  name: 'Alice',
  department: 'Engineering',
  salary: 100_000,
});

// 链式查询
const page = await employees
  .query()
  .where('department', 'eq', 'Engineering')
  .orderBy('salary', 'desc')
  .limit(10)
  .execute();

// 执行动作
const result = await client.action.execute(
  'promote-employee',
  { newTitle: 'Staff Engineer' },
  { onObject: { objectTypeName: 'employee', primaryKey: 'alice' } },
);
```

## 核心概念

- `OntologyClient`：运行时入口，管理 HTTP 客户端、元数据注册、仓库与动作/指标调用器。
- `RuntimeRepository<T>`：按对象类型划分的仓库，提供 `create`、`get`、`query` 等操作。
- `RuntimeObject<T>`：运行时对象实例，支持 `get` / `set` 读写属性，以及 `update`、`delete`、`navigate`。
- `RuntimeQuery<T>`：链式查询构造器，支持 `where`、`orderBy`、`limit`、`offset`、`first`、`execute`。
- `RuntimeActionInvoker`：执行 Ontology Action，支持对象级与全局动作。
- `RuntimeMetricInvoker`：评估 Ontology Metric。
- `RuntimeLinkNavigator`：通过 Link Type 导航到关联对象。

## 协议类型导出

`@loambase/osdk-runtime` 直接导出标准线协议类型（`QuerySpec`、`QueryResult`、`ExplainPlan`、`ObjectSchemaRespVo` 等），并内置 `createMockFetch` 用于零后端本地单测。

## 更多信息

- 示例代码见 [`examples/usage.ts`](./examples/usage.ts)
- TypeScript SDK 协议标准见项目文档
