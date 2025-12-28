const mongoose = require('mongoose');

// Сначала определяем все схемы
const orderItemSchema = new mongoose.Schema({
    productId: String,
    productName: String,
    quantity: Number,
    price: Number
});

const shippingAddressSchema = new mongoose.Schema({
    street: String,
    city: String,
    country: String,
    zipCode: String
});

const orderSchema = new mongoose.Schema({
    userId: {
        type: String,
        required: true
    },
    items: [orderItemSchema],
    totalAmount: {
        type: Number,
        required: true
    },
    status: {
        type: String,
        enum: ['PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'COMPLETED'],
        default: 'PENDING'
    },
    paymentId: String,
    paymentStatus: {
        type: String,
        enum: ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'],
        default: 'PENDING'
    },
    shippingAddress: shippingAddressSchema,
    sagaId: String,
    metadata: mongoose.Schema.Types.Mixed,
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

orderSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

const sagaStepSchema = new mongoose.Schema({
    step: {
        type: String,
        enum: ['ORDER_CREATED', 'PAYMENT_PROCESSING', 'PAYMENT_VERIFIED',
            'NOTIFICATION_SENT', 'COMPLETED', 'COMPENSATING', 'REFUND_PROCESSED'],
        required: true
    },
    status: {
        type: String,
        enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED'],
        default: 'PENDING'
    },
    timestamp: {
        type: Date,
        default: Date.now
    },
    error: String,
    metadata: mongoose.Schema.Types.Mixed
});

const orderSagaSchema = new mongoose.Schema({
    sagaId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    orderId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
        required: true
    },
    status: {
        type: String,
        enum: ['IN_PROGRESS', 'COMPLETED', 'FAILED', 'COMPENSATED', 'COMPLETED_WITH_WARNINGS'],
        default: 'IN_PROGRESS'
    },
    currentStep: {
        type: String,
        enum: ['ORDER_CREATED', 'PAYMENT_PROCESSING', 'PAYMENT_VERIFIED',
            'NOTIFICATION_SENT', 'COMPLETED', 'COMPENSATING'],
        default: 'ORDER_CREATED'
    },
    steps: [sagaStepSchema],
    compensationSteps: [sagaStepSchema],
    createdAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

// Индексы
orderSagaSchema.index({ status: 1 });
orderSagaSchema.index({ createdAt: -1 });
orderSagaSchema.index({ orderId: 1 });

orderSagaSchema.pre('save', function(next) {
    this.updatedAt = Date.now();
    next();
});

// Экспортируем модели
const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
const OrderSaga = mongoose.models.OrderSaga || mongoose.model('OrderSaga', orderSagaSchema);

module.exports = {
    Order,
    OrderSaga
};