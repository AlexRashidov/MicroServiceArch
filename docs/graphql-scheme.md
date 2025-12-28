# GraphQL API Documentation

## Оглавление
- [Введение](#введение)
- [Базовые типы](#базовые-типы)
- [Запросы (Queries)](#запросы-queries)
- [Мутации (Mutations)](#мутации-mutations)
- [Сравнение REST vs GraphQL](#сравнение-rest-vs-graphql)


## Введение

GraphQL Gateway предоставляет единую точку доступа к данным из нескольких микросервисов. В отличие от REST API, GraphQL позволяет клиентам запрашивать именно те данные, которые им нужны, в одном запросе.

**Базовый URL:** `http://localhost:4000/graphql`  
**Playground:** `http://localhost:4000/graphql` (интерактивная среда для тестирования)

## Базовые типы

### Order (Заказ)
```
type Order {
  id: ID!
  userId: String!
  items: [OrderItem!]!
  totalAmount: Float!
  status: String!
  createdAt: String
}
```
### OrderItem
```
type OrderItem {
  productId: String!
  quantity: Int!
  price: Float!
  product: Product
}
```
### Product
```
type Product {
  id: ID!
  name: String!
  description: String
  price: Float!
  category: String
  inStock: Boolean
  stockQuantity: Int
}
```
### User
```
type User {
  id: ID!
  name: String!
  email: String!
}
```
### UserOrder
```
type UserOrder {
  order: Order!
  user: User
}
```
### AllData
```
type AllData {
  orders: [Order!]!
  products: [Product!]!
  users: [User!]!
}
```
## Запросы
### orders
```
query {
  orders {
    id
    userId
    totalAmount
    status
    items {
      productId
      quantity
      price
    }
  }
}
```
### ordersByUser

```
query GetUserOrders($userId: String!) {
  ordersByUser(userId: $userId) {
    id
    totalAmount
    status
    items {
      productId
      quantity
      price
    }
  }
}
```
### order
```
query GetOrder($orderId: ID!) {
  order(id: $orderId) {
    id
    userId
    totalAmount
    status
    items {
      productId
      quantity
      price
    }
  }
}
```
### products
```
query {
  products {
    id
    name
    price
    category
    inStock
  }
}
```
### product
```
query GetProduct($productId: ID!) {
  product(id: $productId) {
    id
    name
    description
    price
    category
  }
}
```
### userOrdersWithProducts
```
query GetUserOrdersWithProducts($userId: String!) {
  userOrdersWithProducts(userId: $userId) {
    order {
      id
      totalAmount
      status
      items {
        quantity
        price
        product {
          name
          description
          category
          price
        }
      }
    }
    user {
      name
      email
    }
  }
}
```
### allData
```
query {
  allData {
    orders {
      id
      userId
      totalAmount
    }
    products {
      id
      name
      price
    }
    users {
      id
      name
      email
    }
  }
}
```
## Мутации
### createOrder
```
mutation CreateOrder($input: CreateOrderInput!) {
  createOrder(input: $input) {
    id
    totalAmount
    status
    items {
      productId
      quantity
      price
    }
  }
}
```
### updateOrderStatus
```
mutation UpdateOrderStatus($id: ID!, $status: String!) {
  updateOrderStatus(id: $id, status: $status) {
    id
    status
  }
}
```
## Сравнение запросов
### REST (много запросов)

```
GET /orders/user/123
GET /catalog/products/1
GET /catalog/products/2
```
### GraphQL (один запрос)

```
query {
  userOrdersWithProducts(userId: "123") {
    order {
      items {
        product {
          name
          price
        }
      }
    }
  }
}

