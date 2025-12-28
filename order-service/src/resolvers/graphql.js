const { gql } = require('apollo-server-express');
const Order = require('../models/');
const OrderSaga = require('../models');

const typeDefs = gql`
  type Order {
    id: ID!
    userId: String!
    items: [OrderItem!]!
    totalAmount: Float!
    status: String!
    paymentStatus: String
    sagaId: String
    createdAt: String!
    updatedAt: String!
  }

  type OrderItem {
    productId: String!
    productName: String!
    quantity: Int!
    price: Float!
  }

  type SagaStep {
    step: String!
    status: String!
    timestamp: String!
    error: String
  }

  type OrderSaga {
    sagaId: String!
    orderId: ID!
    currentStep: String!
    status: String!
    steps: [SagaStep!]!
  }

  type Query {
    order(id: ID!): Order
    ordersByUser(userId: String!): [Order!]!
    sagaStatus(sagaId: String!): OrderSaga
  }

  type Mutation {
    createOrder(
      userId: String!
      items: [OrderItemInput!]!
      totalAmount: Float!
      shippingAddress: ShippingAddressInput!
    ): OrderResponse!
    
    cancelOrder(orderId: ID!): CancelResponse!
  }

  input OrderItemInput {
    productId: String!
    productName: String!
    quantity: Int!
    price: Float!
  }

  input ShippingAddressInput {
    street: String!
    city: String!
    country: String!
    zipCode: String!
  }

  type OrderResponse {
    success: Boolean!
    orderId: ID!
    sagaId: String!
    message: String!
  }

  type CancelResponse {
    success: Boolean!
    message: String!
  }
`;

const resolvers = {
    Query: {
        order: async (_, { id }) => await Order.findById(id),
        ordersByUser: async (_, { userId }) => await Order.find({ userId }),
        sagaStatus: async (_, { sagaId }) => await OrderSaga.findOne({ sagaId })
    },
    Mutation: {
        createOrder: async (_, args) => {
            const orderController = require('./rest');
            // Здесь будет логика создания заказа через REST контроллер
        },
        cancelOrder: async (_, { orderId }) => {
            const orderController = require('./rest');
            // Логика отмены заказа
        }
    }
};

module.exports = { typeDefs, resolvers };