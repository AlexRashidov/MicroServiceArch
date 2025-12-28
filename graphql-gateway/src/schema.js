const { gql } = require('apollo-server-express');

const typeDefs = gql`
  type OrderItem {
    productId: String!
    quantity: Int!
    price: Float!
    product: Product
  }

  type Order {
    id: ID!
    userId: String!
    items: [OrderItem!]!
    totalAmount: Float!
    status: String!
    createdAt: String
  }

  type Product {
    id: ID!
    name: String!
    description: String
    price: Float!
    category: String
    inStock: Boolean
    stockQuantity: Int
  }

  type User {
    id: ID!
    name: String!
    email: String!
  }

  type UserOrder {
    order: Order!
    user: User
  }

  type Query {
    # Orders
    orders: [Order!]!
    order(id: ID!): Order
    ordersByUser(userId: String!): [Order!]!
    
    # Products
    products: [Product!]!
    product(id: ID!): Product
    
    # Combined queries
    userOrdersWithProducts(userId: String!): [UserOrder!]!
    allData: AllData!
  }

  type AllData {
    orders: [Order!]!
    products: [Product!]!
    users: [User!]!
  }

  input CreateOrderInput {
    userId: String!
    items: [OrderItemInput!]!
    totalAmount: Float!
  }

  input OrderItemInput {
    productId: String!
    quantity: Int!
    price: Float!
  }

  type Mutation {
    createOrder(input: CreateOrderInput!): Order!
    updateOrderStatus(id: ID!, status: String!): Order!
  }
`;

module.exports = typeDefs;