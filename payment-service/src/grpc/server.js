const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const paymentProcessor = require('../paymentProcessor');

class GrpcServer {
    constructor() {
        // Динамическая загрузка .proto файла БЕЗ генерации кода
        const PROTO_PATH = path.join(__dirname, '../../proto/payment.proto');

        const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
            keepCase: true,
            longs: String,
            enums: String,
            defaults: true,
            oneofs: true
        });

        const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
        this.paymentProto = protoDescriptor.payment;

        this.server = new grpc.Server();
        this.port = process.env.GRPC_PORT || 50051;
    }

    async processPayment(call, callback) {
        try {
            console.log(`gRPC: Processing payment for order ${call.request.order_id}`);

            // Имитация платежа (пока без Circuit Breaker)
            const payment = await paymentProcessor.processPayment({
                orderId: call.request.order_id,
                userId: call.request.user_id,
                amount: call.request.amount,
                currency: call.request.currency || 'USD',
                paymentMethod: call.request.payment_method || 'card'
            });

            callback(null, {
                payment_id: payment.id,
                status: payment.status,
                message: payment.message || 'Payment processed',
                timestamp: payment.timestamp
            });

        } catch (error) {
            console.error('gRPC payment error:', error);
            callback({
                code: grpc.status.INTERNAL,
                message: error.message
            });
        }
    }

    async getPaymentStatus(call, callback) {
        try {
            const payment = await paymentProcessor.getPaymentStatus(call.request.payment_id);

            callback(null, {
                payment_id: payment.id,
                status: payment.status,
                order_id: payment.orderId,
                amount: payment.amount,
                timestamp: payment.timestamp
            });

        } catch (error) {
            callback({
                code: grpc.status.NOT_FOUND,
                message: error.message
            });
        }
    }

    async refundPayment(call, callback) {
        try {
            const refund = await paymentProcessor.refundPayment(
                call.request.payment_id,
                call.request.amount,
                call.request.reason
            );

            callback(null, {
                refund_id: refund.id,
                status: refund.status,
                message: 'Refund processed',
                timestamp: refund.timestamp
            });

        } catch (error) {
            callback({
                code: grpc.status.INTERNAL,
                message: error.message
            });
        }
    }

    start() {
        this.server.addService(this.paymentProto.PaymentService.service, {
            ProcessPayment: this.processPayment.bind(this),
            GetPaymentStatus: this.getPaymentStatus.bind(this),
            RefundPayment: this.refundPayment.bind(this)
        });

        this.server.bindAsync(
            `0.0.0.0:${this.port}`,
            grpc.ServerCredentials.createInsecure(),
            (error, port) => {
                if (error) {
                    console.error('❌ gRPC server failed to start:', error);
                    return;
                }
                console.log(`✅ gRPC Payment Service running on port ${port}`);
                this.server.start();
            }
        );
    }

    stop() {
        if (this.server) {
            this.server.forceShutdown();
            console.log('🛑 gRPC server stopped');
        }
    }
}

module.exports = new GrpcServer();