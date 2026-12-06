import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { CartItem } from './cart-item.entity';
import { Product } from '../products/product.entity';
import { ProductsService } from '../products/products.service';
import {
  AddToCartDto,
  CartItemResponse,
  UpdateCartItemDto,
} from './dto/cart.dto';

@Injectable()
export class CartService {
  constructor(
    @InjectRepository(CartItem)
    private readonly cartItemRepository: Repository<CartItem>,
    private readonly productsService: ProductsService,
  ) {}

  async getCart(userId: string): Promise<CartItemResponse[]> {
    const items = await this.cartItemRepository.find({
      where: { userId },
      relations: { product: { category: true, brand: true } },
      order: { createdAt: 'DESC' },
    });

    return items
      .filter((item) => item.product)
      .map((item) => this.toResponse(item));
  }

  async addToCart(
    userId: string,
    addToCartDto: AddToCartDto,
  ): Promise<CartItemResponse> {
    const quantity = addToCartDto.quantity ?? 1;
    await this.getAvailableProduct(addToCartDto.productId);

    // Single atomic upsert: concurrent adds for the same user/product can no
    // longer create duplicate rows or lose increments (unique key backs it).
    await this.cartItemRepository.manager.query(
      'INSERT INTO `cart_items` (`id`, `userId`, `productId`, `quantity`, `createdAt`, `updatedAt`) ' +
        'VALUES (?, ?, ?, ?, NOW(6), NOW(6)) ' +
        'ON DUPLICATE KEY UPDATE `quantity` = `quantity` + VALUES(`quantity`)',
      [crypto.randomUUID(), userId, addToCartDto.productId, quantity],
    );

    const item = await this.cartItemRepository.findOne({
      where: { userId, productId: addToCartDto.productId },
      relations: { product: true },
    });

    if (!item || !item.product) {
      throw new NotFoundException('محصول یافت نشد');
    }

    if (item.quantity > item.product.stock) {
      const clamped = Math.max(item.product.stock, 0);
      if (clamped === 0) {
        await this.cartItemRepository.delete({ id: item.id, userId });
        throw new BadRequestException('این محصول موجود نیست');
      }
      await this.cartItemRepository.update(
        { id: item.id, userId },
        { quantity: clamped },
      );
      throw new BadRequestException(
        `بیشترین تعداد قابل خرید ${clamped} عدد است`,
      );
    }

    return this.toResponse(item);
  }

  async updateCartItem(
    userId: string,
    cartItemId: string,
    updateCartItemDto: UpdateCartItemDto,
  ): Promise<CartItemResponse> {
    const cartItem = await this.cartItemRepository.findOne({
      where: { id: cartItemId, userId },
      relations: { product: true },
    });

    if (!cartItem) {
      throw new NotFoundException('محصول در سبد خرید یافت نشد');
    }

    this.assertStock(cartItem.product, updateCartItemDto.quantity);

    await this.cartItemRepository.update(
      { id: cartItem.id, userId },
      { quantity: updateCartItemDto.quantity },
    );
    cartItem.quantity = updateCartItemDto.quantity;
    return this.toResponse(cartItem);
  }

  async removeFromCart(userId: string, cartItemId: string): Promise<void> {
    const result = await this.cartItemRepository.delete({
      id: cartItemId,
      userId,
    });

    if (result.affected === 0) {
      throw new NotFoundException('محصول در سبد خرید یافت نشد');
    }
  }

  async clearCart(userId: string): Promise<void> {
    await this.cartItemRepository.delete({ userId });
  }

  private async getAvailableProduct(productId: string): Promise<Product> {
    const product = await this.productsService.findOne(productId);

    if (!product.isActive) {
      throw new BadRequestException('این محصول غیرفعال است');
    }

    if (product.stock <= 0) {
      throw new BadRequestException('این محصول موجود نیست');
    }

    return product;
  }

  private assertStock(product: Product, quantity: number): void {
    if (quantity > product.stock) {
      throw new BadRequestException(
        `بیشترین تعداد قابل خرید ${product.stock} عدد است`,
      );
    }
  }

  private toResponse(item: CartItem): CartItemResponse {
    if (!item.product) {
      throw new NotFoundException('محصول یافت نشد');
    }

    return {
      id: item.id,
      productId: item.productId,
      product: {
        id: item.product.id,
        name: item.product.name,
        slug: item.product.slug,
        price: Number(item.product.price),
        imageUrl: item.product.imageUrl,
        stock: item.product.stock,
      },
      quantity: item.quantity,
      totalPrice: Number(item.product.price) * item.quantity,
    };
  }
}
